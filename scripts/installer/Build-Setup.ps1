$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$project = Join-Path $PSScriptRoot 'StoryAliveSetup.csproj'
$output = Join-Path $repoRoot 'installer-output'

Write-Host 'Publishing self-contained Windows x64 setup builder...'
dotnet publish $project -c Release -r win-x64 --self-contained true -o $output -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true
if ($LASTEXITCODE -ne 0) {
	throw "dotnet publish failed with exit code $LASTEXITCODE"
}

Write-Host "Setup builder created: $(Join-Path $output 'StoryAliveSetup.exe')"
