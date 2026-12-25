const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
let local;
if(!app.requestSingleInstanceLock())app.quit();
app.whenReady().then(async()=>{
  const {startServer}=await import('../backend/server.mjs');local=await startServer({dataDir:path.join(app.getPath('userData'),'data')});
  const win=new BrowserWindow({width:1450,height:940,minWidth:850,minHeight:640,backgroundColor:'#f6f7f5',title:'Quincena',webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith(local.url+'/'))event.preventDefault();});
  win.loadURL(local.url);app.on('second-instance',()=>{if(win.isMinimized())win.restore();win.focus();});
});
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>{local?.close();});
