<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class ExtranetContent extends Model
{
    use HasFactory;

    protected $fillable = [
        'scope',
        'segment',
        'parent_folder',
        'name',
        'type',
        'path',
        'size',
        'is_downloaded',
        'download_attempts',
        'nse_created_at',
        'nse_modified_at',
    ];

    protected function casts(): array
    {
        return [
            'size' => 'integer',
            'is_downloaded' => 'boolean',
            'download_attempts' => 'integer',
            'nse_created_at' => 'datetime',
            'nse_modified_at' => 'datetime',
        ];
    }
}
