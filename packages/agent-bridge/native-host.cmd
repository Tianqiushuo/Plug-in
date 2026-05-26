@echo off
REM Chrome Native Messaging 会通过主机清单中的 path 启动本脚本；
REM 工作目录切换到脚本所在目录后再启动编译后的 Node 入口。
cd /d "%~dp0"
node "%~dp0dist\native-host.js"
