$ErrorActionPreference = "Stop"

Write-Host "=== Building WASM modules ===" -ForegroundColor Cyan

$env:PATH += ";D:\桌面\wabiaozhu\wb\wb85\emsdk;D:\桌面\wabiaozhu\wb\wb85\emsdk\upstream\emscripten"
$env:EMSDK = "D:/桌面/wabiaozhu/wb/wb85/emsdk"
$env:EMSDK_NODE = "D:\桌面\wabiaozhu\wb\wb85\emsdk\node\22.16.0_64bit\bin\node.exe"
$env:EMSDK_PYTHON = "D:\桌面\wabiaozhu\wb\wb85\emsdk\python\3.13.3_64bit\python.exe"

Write-Host ""
Write-Host "1. Building hand-written JSON parser..." -ForegroundColor Yellow

$jsonParserArgs = @(
    "-O3",
    "--bind",
    "-std=c++17",
    "-s", "EXPORT_ES6=1",
    "-s", "MODULARIZE=1",
    "-s", "SINGLE_FILE=0",
    "-s", "ALLOW_MEMORY_GROWTH=1",
    "-s", "TOTAL_MEMORY=67108864",
    "-o", "json_parser.js",
    "json_parser.cpp"
)

& emcc @jsonParserArgs
if ($LASTEXITCODE -ne 0) {
    Write-Host "Failed to build json_parser" -ForegroundColor Red
    exit 1
}
Write-Host "   json_parser built successfully!" -ForegroundColor Green

Write-Host ""
Write-Host "2. Building simdjson parser..." -ForegroundColor Yellow

$simdJsonArgs = @(
    "-O3",
    "--bind",
    "-std=c++17",
    "-I.",
    "-s", "EXPORT_ES6=1",
    "-s", "MODULARIZE=1",
    "-s", "SINGLE_FILE=0",
    "-s", "ALLOW_MEMORY_GROWTH=1",
    "-s", "TOTAL_MEMORY=268435456",
    "-s", "DISABLE_EXCEPTION_CATCHING=0",
    "-o", "simdjson_parser.js",
    "simdjson_parser.cpp",
    "simdjson/simdjson.cpp"
)

& emcc @simdJsonArgs
if ($LASTEXITCODE -ne 0) {
    Write-Host "Failed to build simdjson_parser" -ForegroundColor Red
    exit 1
}
Write-Host "   simdjson_parser built successfully!" -ForegroundColor Green

Write-Host ""
Write-Host "=== All WASM modules built successfully! ===" -ForegroundColor Green
