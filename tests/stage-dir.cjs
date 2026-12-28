'use strict';
// Keep browser regressions on the same version as build.py --stage.
const path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const version=fs.readFileSync(path.join(root,'tools','desktop_paths.py'),'utf8').match(/^VERSION\s*=\s*["'](\d+\.\d+\.\d+)["']/m);
if(!version&&!process.env.STAGE_DIR)throw Error('Missing desktop build version');
module.exports=process.env.STAGE_DIR?path.resolve(process.env.STAGE_DIR):path.join(root,'desktop','build',version[1]);
