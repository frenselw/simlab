'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const manifest=require('../sim/rocket-side-booster-lab/assets.json');
const defaultDist=path.join(root,'output/sites/simlab-meadow-launch/dist');
function excluded(file){
  if(/\/assets\/(global-detail\/|global\/cell-)/.test(file))return 'inactive terrain streaming';
  if(/terrain-sample|terrain-relay|precise-terrain|vendor\/geotiff/.test(file))return 'standalone terrain experiment';
}
function build(dist=defaultDist){
  const report={files:[],excluded:[],bytes:0};
  function write(file,data){
    const target=path.join(dist,file);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,data);
    report.files.push({file,bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')});
    report.bytes+=data.length;
  }
  for(const file of manifest.files){
    const reason=excluded(file);
    if(reason){report.excluded.push({file,reason});continue;}
    const data=fs.readFileSync(path.join(root,'sim',file));
    write(file,data);
    if(file===manifest.entry){
      const html=data.toString();
      if(!html.includes('<head>')||html.includes('data-launch-site'))throw Error('Invalid workshop entry');
      write('index.html',Buffer.from(html.replace('<head>','<head><base href="./rocket-side-booster-lab/">')));
    }
  }
  const expected=new Set(report.files.map(item=>item.file));
  for(const file of fs.readdirSync(dist,{recursive:true})){
    if(fs.statSync(path.join(dist,file)).isFile()&&!expected.has(file.replaceAll('\\','/')))throw Error('Unexpected site file '+file);
  }
  const reports=path.join(root,'output/reports');
  fs.mkdirSync(reports,{recursive:true});
  fs.writeFileSync(path.join(reports,'rocket-site.json'),JSON.stringify(report,null,2));
  console.log(report.files.length+' files, '+report.bytes+' bytes');
}
module.exports={build};
if(require.main===module)build();
