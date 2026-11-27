<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('extranet_contents', function (Blueprint $table) {
            $table->id();
            $table->string('scope', 10)->default('member');
            $table->string('segment', 20);
            $table->string('parent_folder', 512)->default('root');
            $table->string('name', 255);
            $table->string('type', 10)->nullable();
            $table->string('path', 2048);
            $table->unsignedBigInteger('size')->nullable();
            $table->boolean('is_downloaded')->default(false);
            $table->unsignedInteger('download_attempts')->default(0);
            $table->timestamp('nse_created_at')->nullable();
            $table->timestamp('nse_modified_at')->nullable();
            $table->timestamps();

            $table->index('nse_modified_at');
        });

        if (DB::getDriverName() === 'mysql') {
            DB::statement('CREATE INDEX extranet_scope_seg_parent_idx ON extranet_contents (scope, segment, parent_folder(100))');
            DB::statement('CREATE INDEX extranet_contents_optim_idx ON extranet_contents (scope, segment, parent_folder(100), type, nse_modified_at)');
            DB::statement('CREATE UNIQUE INDEX extranet_unique_filesystem ON extranet_contents (scope, segment, parent_folder(100), name(100))');
        } else {
            Schema::table('extranet_contents', function (Blueprint $table) {
                $table->index(['scope', 'segment', 'parent_folder'], 'extranet_scope_seg_parent_idx');
                $table->index(['scope', 'segment', 'parent_folder', 'type', 'nse_modified_at'], 'extranet_contents_optim_idx');
                $table->unique(['scope', 'segment', 'parent_folder', 'name'], 'extranet_unique_filesystem');
            });
        }

        Schema::create('extranet_sync_jobs', function (Blueprint $table) {
            $table->id();
            $table->string('scope', 10);
            $table->string('segment', 20);
            $table->timestamp('last_synced_at')->nullable();
            $table->string('status', 20)->default('idle');
            $table->unsignedInteger('created_count')->default(0);
            $table->unsignedInteger('updated_count')->default(0);
            $table->unsignedInteger('deleted_count')->default(0);
            $table->text('error_message')->nullable();
            $table->timestamps();

            $table->unique(['scope', 'segment'], 'extranet_sync_scope_segment_unique');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('extranet_sync_jobs');
        Schema::dropIfExists('extranet_contents');
    }
};
