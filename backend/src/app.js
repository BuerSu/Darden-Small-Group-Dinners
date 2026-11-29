import express from 'express';
import {fileURLToPath} from 'node:url';
import {AppError} from './errors.js';
import {createAuth} from './middleware/auth.js';
import {createControllers} from './controllers/dinners.controller.js';
import {dinnerRoutes} from './routes/dinners.routes.js';
const publicRoot=fileURLToPath(new URL('../../frontend/public/',import.meta.url));
export function createApp({service,config,auth=createAuth(config),logger=console}){
  const app=express();app.disable('x-powered-by');
  app.use((req,res,next)=>{
    res.set({'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin',
      'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
    if(req.path.startsWith('/api')){
      res.set('Cache-Control','no-store');
      if(config.authMode==='demo' && !['localhost','127.0.0.1','[::1]','::1'].includes(req.hostname))return next(new AppError(403,'LOCAL_ONLY','Sample identity works on localhost only.'));
      try{if(req.get('origin') && new URL(req.get('origin')).host!==req.get('host'))throw Error();}catch{return next(new AppError(403,'ORIGIN_REJECTED','Cross-origin requests are not allowed.'));}
      if(['POST','PATCH','PUT'].includes(req.method) && !req.is('application/json'))return next(new AppError(415,'JSON_REQUIRED','Send application/json.'));
    }
    next();
  });
  app.use(express.json({limit:'24kb'}));
  app.get('/api/config',(_req,res)=>res.json({authMode:config.authMode,dataSource:'postgres',localOnly:config.authMode==='demo'}));
  app.post('/api/session',auth.login);app.delete('/api/session',auth.logout);
  app.use('/api',async(req,_res,next)=>{try{req.userId=await auth.identify(req);next();}catch(error){next(error);}});
  app.use('/api',dinnerRoutes(createControllers(service)));
  app.use('/api',(_req,_res,next)=>next(new AppError(404,'NOT_FOUND','API endpoint not found.')));
  app.get('/',(_req,res)=>res.redirect('/my-dinners.html'));
  app.use(express.static(publicRoot,{dotfiles:'deny',index:false}));
  app.use((_req,res)=>res.status(404).type('text').send('Page not found.'));
  app.use((error,_req,res,_next)=>{
    if(error instanceof AppError)return res.status(error.status).json({error:{code:error.code,message:error.message}});
    if(error.type==='entity.parse.failed')return res.status(400).json({error:{code:'INVALID_JSON',message:'Invalid JSON request.'}});
    if(error.type==='entity.too.large')return res.status(413).json({error:{code:'REQUEST_TOO_LARGE',message:'Request is too large.'}});
    logger.error('Request failed.',{code:error.code || 'INTERNAL'});
    res.status(503).json({error:{code:'DATABASE_UNAVAILABLE',message:'Unable to load or save dinner data. Please try again.'}});
  });
  return app;
}
