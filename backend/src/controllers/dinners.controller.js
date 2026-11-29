export function createControllers(service){return {
  me:async(req,res)=>{const profile=await service.actor(req.userId);res.json({profile});},
  list:async(req,res)=>res.json(await service.list(req.userId)),
  get:async(req,res)=>res.json(await service.get(req.userId,req.params.id)),
  cancel:async(req,res)=>res.json(await service.cancel(req.userId,req.params.id)),
  hostList:async(req,res)=>res.json(await service.hostList(req.userId)),
  hostGet:async(req,res)=>res.json(await service.hostGet(req.userId,req.params.id)),
  hostUpdate:async(req,res)=>res.json(await service.hostChange(req.userId,req.params.id,req.body)),
  hostCancel:async(req,res)=>res.json(await service.hostChange(req.userId,req.params.id,null,{cancel:true}))
};}
