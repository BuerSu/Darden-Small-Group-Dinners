import {Router} from 'express';
export function dinnerRoutes(controllers){
  const router=Router();
  router.get('/me',controllers.me);
  router.get('/me/registrations',controllers.list);
  router.get('/me/registrations/:id',controllers.get);
  router.post('/me/registrations/:id/cancel',controllers.cancel);
  router.get('/host/account',controllers.me);
  router.get('/host/dinners',controllers.hostList);
  router.get('/host/dinners/:id',controllers.hostGet);
  router.patch('/host/dinners/:id',controllers.hostUpdate);
  router.post('/host/dinners/:id/cancel',controllers.hostCancel);
  return router;
}
