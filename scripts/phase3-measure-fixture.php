<?php

declare(strict_types=1);

require __DIR__.'/../apps/api/vendor/autoload.php';
$app = require __DIR__.'/../apps/api/bootstrap/app.php';
$app->make(\Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use App\Models\CameraSource;
use App\Models\User;
use App\Services\CameraSourceStore;
use App\Services\MapWorkflow;

$mapId = config('senkom.map_id');
if (!app()->environment('testing') || !str_ends_with(config('database.connections.mysql.database'), '_test') || config('database.connections.mysql.host') !== '127.0.0.1') {
    throw new RuntimeException('Measurement fixture requires isolated loopback *_test database.');
}
$count = filter_var($argv[1] ?? null, FILTER_VALIDATE_INT);
if (!in_array($count, [0, 1, 2, 4, 8], true)) throw new InvalidArgumentException('Invalid measurement camera count.');
$workflow = app(MapWorkflow::class);
$actor = User::where('email', $mapId.'@example.invalid')->firstOrFail();
$map = $workflow->map($mapId);
$workflow->edit($mapId, $workflow->etag($map), $actor, function (array $content) use ($count): array {
    $template = $content['cameras'][0];
    $content['cameras'] = [];
    for ($i = 1; $i <= 8; $i++) {
        $content['cameras'][] = $template + [];
        $content['cameras'][$i - 1]['id'] = sprintf('demo-camera-%02d', $i);
        $content['cameras'][$i - 1]['code'] = sprintf('DEMO-CAM-%02d', $i);
        $content['cameras'][$i - 1]['name'] = sprintf('Synthetic lab camera %02d', $i);
        $content['cameras'][$i - 1]['enabled'] = $i <= $count;
    }
    return $content;
}, 'measure.camera-count');
for ($i = 1; $i <= 8; $i++) {
    $cameraId = sprintf('demo-camera-%02d', $i);
    if (!CameraSource::where('map_id', $mapId)->where('camera_id', $cameraId)->exists()) {
        app(CameraSourceStore::class)->create($mapId, [
            'cameraId' => $cameraId,
            'sourceType' => 'rtsp',
            'sourceUri' => 'rtsp://synthetic-user:synthetic-password@camera.example.invalid/live',
            'enabled' => true,
        ]);
    }
}
$map = $workflow->map($mapId);
if (!$workflow->validate($mapId, $workflow->etag($map), $actor)['valid']) throw new RuntimeException('Measurement map validation failed.');
$map = $workflow->map($mapId);
$workflow->publish($mapId, $workflow->etag($map), $actor);
echo "PASS measurement fixture count=$count.\n";
