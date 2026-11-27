<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class ExtranetSyncJob extends Model
{
    use HasFactory;

    protected $fillable = [
        'scope',
        'segment',
        'last_synced_at',
        'status',
        'created_count',
        'updated_count',
        'deleted_count',
        'error_message',
    ];

    protected function casts(): array
    {
        return [
            'last_synced_at' => 'datetime',
            'created_count' => 'integer',
            'updated_count' => 'integer',
            'deleted_count' => 'integer',
        ];
    }
}
