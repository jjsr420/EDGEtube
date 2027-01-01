@echo off
setlocal
rem Run from an x64 Native Tools Command Prompt after npm ci.
pushd "%~dp0..\.." || exit /b 1
if not exist "build\hud-key" mkdir "build\hud-key"
set "OUT=build\hud-key"
set "SRC=scripts\EDGEtube"
cl /nologo /std:c++17 /W4 /WX /O2 /MT "%SRC%\hud-key-test.cpp" /Fo"%OUT%\hud-key-test.obj" /Fe"%OUT%\hud-key-test.exe" user32.lib || exit /b 1
"%OUT%\hud-key-test.exe" || exit /b 1
lib /nologo /machine:x64 /def:"%SRC%\rednode.def" /out:"%OUT%\rednode.lib" || exit /b 1
cl /nologo /std:c++17 /W4 /WX /O2 /MT /LD /guard:cf /I"%SRC%\node_modules\node-api-headers\include" "%SRC%\hud-key.cpp" /Fo"%OUT%\hud-key.obj" /link "%OUT%\rednode.lib" user32.lib /DYNAMICBASE /NXCOMPAT /Brepro /IMPLIB:"%OUT%\hud-key.lib" /OUT:"%OUT%\hud-key.node" || exit /b 1
copy /Y "%OUT%\hud-key.node" "source\EDGEtube\red4ext\plugins\REDnode\apps\edgetube\hud-key.node" >nul || exit /b 1
popd
endlocal
