<?php

namespace App\Services\Extranet;

use App\Models\ExtranetContent;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use InvalidArgumentException;
use RuntimeException;
use ZipArchive;

class ExtranetFileService
{
    public function __construct(
        private readonly ExtranetApiService $apiService
    ) {}

    /**
     * Prepare a local decompressed/CSV file for download, deduplicating concurrent requests via Cache::lock.
     */
    public function prepareDownload(ExtranetContent $file, string $source = 'today', ?string $archiveDate = null): string
    {
        if (strtolower((string) $file->type) === 'folder') {
            throw new InvalidArgumentException('Folders cannot be downloaded directly.');
        }

        $lock = Cache::lock("extranet:download:{$file->id}", 120);

        if (! $lock->block(90)) {
            throw new RuntimeException('Another download for this file is currently in progress.');
        }

        try {
            $rawRelativePath = $this->buildRelativePath($file, $source, $archiveDate, true);
            $finalRelativePath = $this->buildRelativePath($file, $source, $archiveDate, false);

            $needsDownload = true;
            if (Storage::exists($finalRelativePath)) {
                if ($source === 'archive') {
                    $needsDownload = false;
                } else {
                    $localModified = Carbon::createFromTimestamp(filemtime(Storage::path($finalRelativePath)));
                    if (! $file->nse_modified_at || ! $file->nse_modified_at->gt($localModified)) {
                        $needsDownload = false;
                    }
                }
            }

            if ($needsDownload) {
                $directory = dirname($rawRelativePath);
                if (! Storage::exists($directory)) {
                    Storage::makeDirectory($directory);
                }

                $folderParam = strtolower((string) $file->parent_folder) === 'root'
                    ? ''
                    : $this->apiService->normalizeFolder($file->parent_folder);

                $absoluteRawPath = Storage::path($rawRelativePath);
                $downloaded = $this->apiService->downloadFileToPath(
                    $file->scope,
                    $file->segment,
                    $folderParam,
                    $file->name,
                    $absoluteRawPath
                );

                if (! $downloaded || ! file_exists($absoluteRawPath)) {
                    $file->increment('download_attempts');

                    throw new RuntimeException("Failed to download file [{$file->name}] from NSE Extranet.");
                }

                $processedAbsPath = $absoluteRawPath;
                if (str_ends_with(strtolower($processedAbsPath), '.gz')) {
                    $processedAbsPath = $this->decompressGzFile($processedAbsPath);
                }

                $extension = strtolower(pathinfo($processedAbsPath, PATHINFO_EXTENSION));
                if (in_array($extension, ['lis', 'txt', 'csv', 'dat'], true)) {
                    $this->convertPipeToCsv($processedAbsPath);
                }

                $file->update([
                    'is_downloaded' => true,
                    'download_attempts' => $file->download_attempts + 1,
                ]);
            }

            if (! Storage::exists($finalRelativePath)) {
                throw new RuntimeException("Prepared file missing after download: {$finalRelativePath}");
            }

            return $finalRelativePath;
        } finally {
            $lock->release();
        }
    }

    /**
     * Resolve relative storage path cleanly while guarding against traversal.
     */
    public function buildRelativePath(
        ExtranetContent $file,
        string $source = 'today',
        ?string $archiveDate = null,
        bool $includeGzSuffix = false
    ): string {
        $dateFolder = $source === 'archive' && $archiveDate
            ? Carbon::parse($archiveDate)->format('Y-m-d')
            : ($file->created_at ? Carbon::parse($file->created_at)->format('Y-m-d') : now()->format('Y-m-d'));

        $folderSegment = '';
        if (! empty($file->parent_folder) && strtolower($file->parent_folder) !== 'root') {
            $cleanFolder = $this->apiService->normalizeFolder($file->parent_folder);
            if ($cleanFolder !== '') {
                $folderSegment = $cleanFolder.'/';
            }
        }

        $safeName = basename($file->name);
        if (! $includeGzSuffix && str_ends_with(strtolower($safeName), '.gz')) {
            $safeName = substr($safeName, 0, -3);
        }

        $baseDir = trim((string) config('extranet.storage_dir', 'extranet'), '/');

        return "{$baseDir}/{$file->scope}/{$dateFolder}/{$file->segment}/{$folderSegment}{$safeName}";
    }

    /**
     * Create a temporary ZIP archive of selected files and return its sanitized ZIP filename.
     */
    public function createBulkZip(array $ids, string $source = 'today', ?string $archiveDate = null): string
    {
        $cleanIds = array_values(array_unique(array_map('intval', $ids)));
        if (empty($cleanIds)) {
            throw new InvalidArgumentException('No files selected.');
        }

        $files = ExtranetContent::whereIn('id', $cleanIds)
            ->where('type', '!=', 'Folder')
            ->get();

        if ($files->isEmpty()) {
            throw new InvalidArgumentException('No matching downloadable files were found.');
        }

        $baseDir = trim((string) config('extranet.storage_dir', 'extranet'), '/');
        $zipDir = "{$baseDir}/temp_zips";
        if (! Storage::exists($zipDir)) {
            Storage::makeDirectory($zipDir);
        }

        $zipFilename = 'extranet_bulk_'.now()->format('Ymd_His').'_'.Str::random(6).'.zip';
        $relativeZipPath = "{$zipDir}/{$zipFilename}";
        $absoluteZipPath = Storage::path($relativeZipPath);

        $zip = new ZipArchive;
        if ($zip->open($absoluteZipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new RuntimeException('Unable to create temporary ZIP archive.');
        }

        $addedNames = [];
        $addedCount = 0;

        foreach ($files as $file) {
            try {
                $relativeFilePath = $this->prepareDownload($file, $source, $archiveDate);
                $absoluteFilePath = Storage::path($relativeFilePath);
                if (! file_exists($absoluteFilePath)) {
                    continue;
                }

                $entryName = basename($relativeFilePath);
                if (in_array($entryName, $addedNames, true)) {
                    $ext = pathinfo($entryName, PATHINFO_EXTENSION);
                    $stem = pathinfo($entryName, PATHINFO_FILENAME);
                    $entryName = $ext ? "{$stem}_{$file->id}.{$ext}" : "{$stem}_{$file->id}";
                }

                $zip->addFile($absoluteFilePath, $entryName);
                $addedNames[] = $entryName;
                $addedCount++;
            } catch (\Throwable $e) {
                Log::warning("Bulk ZIP skipped file ID {$file->id}: ".$e->getMessage());
            }
        }

        $zip->close();

        if ($addedCount === 0) {
            if (file_exists($absoluteZipPath)) {
                @unlink($absoluteZipPath);
            }

            throw new RuntimeException('None of the selected files could be downloaded.');
        }

        return $zipFilename;
    }

    public function getBulkZipAbsolutePath(string $filename): string
    {
        $safeFilename = basename($filename);
        if (! Str::endsWith($safeFilename, '.zip') || str_contains($safeFilename, '..')) {
            throw new InvalidArgumentException('Invalid ZIP filename.');
        }

        $baseDir = trim((string) config('extranet.storage_dir', 'extranet'), '/');
        $relativePath = "{$baseDir}/temp_zips/{$safeFilename}";

        if (! Storage::exists($relativePath)) {
            throw new RuntimeException('ZIP archive not found.');
        }

        return Storage::path($relativePath);
    }

    private function decompressGzFile(string $filePath): string
    {
        if (! file_exists($filePath) || filesize($filePath) === 0) {
            return $filePath;
        }

        $handle = fopen($filePath, 'rb');
        if (! $handle) {
            return $filePath;
        }
        $magic = fread($handle, 2);
        fclose($handle);

        if ($magic !== "\x1f\x8b") {
            Log::warning("Extranet GZ Decompress: invalid gzip magic bytes on {$filePath}");

            return $filePath;
        }

        $outFilePath = substr($filePath, 0, -3);
        $gz = gzopen($filePath, 'rb');
        $out = fopen($outFilePath, 'wb');

        if (! $gz || ! $out) {
            if ($gz) {
                gzclose($gz);
            }
            if ($out) {
                fclose($out);
            }

            return $filePath;
        }

        stream_copy_to_stream($gz, $out);
        gzclose($gz);
        fclose($out);

        if (file_exists($outFilePath) && filesize($outFilePath) > 0) {
            @unlink($filePath);

            return $outFilePath;
        }

        return $filePath;
    }

    private function convertPipeToCsv(string $filePath): void
    {
        if (! file_exists($filePath) || filesize($filePath) === 0) {
            return;
        }

        $peek = fopen($filePath, 'r');
        if (! $peek) {
            return;
        }
        $firstLine = fgets($peek);
        fclose($peek);

        if ($firstLine === false || ! str_contains($firstLine, '|')) {
            return;
        }

        $in = fopen($filePath, 'r');
        $tmpPath = $filePath.'.tmp';
        $out = fopen($tmpPath, 'w');

        if (! $in || ! $out) {
            if ($in) {
                fclose($in);
            }
            if ($out) {
                fclose($out);
            }

            return;
        }

        while (($line = fgets($in)) !== false) {
            $fields = explode('|', rtrim($line, "\r\n"));
            fputcsv($out, $fields, ',');
        }

        fclose($in);
        fclose($out);

        if (! @rename($tmpPath, $filePath) && file_exists($tmpPath)) {
            @unlink($tmpPath);
        }
    }
}
