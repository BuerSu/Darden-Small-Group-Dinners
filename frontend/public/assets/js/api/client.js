/* Same-origin HTTP client. Database credentials never enter the browser. */
(() => {
  'use strict';
  let clock=null;
  class ApiError extends Error {constructor(status,code,message){super(message);this.status=status;this.code=code;}}
  async function request(path,{method='GET',body,signal}={}){
    let response;
    try{response=await fetch('/api'+path,{method,credentials:'same-origin',cache:'no-store',signal,
      headers:body===undefined?{}:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});}
    catch{throw new ApiError(0,'NETWORK_ERROR','Unable to reach the server. Check your connection and try again.');}
    let data;try{data=await response.json();}catch{throw new ApiError(response.status,'INVALID_RESPONSE','The server returned an unexpected response.');}
    if(!response.ok)throw new ApiError(response.status,data.error?.code || 'REQUEST_FAILED',data.error?.message || 'The request failed.');
    if(data.serverTime)clock={time:Date.parse(data.serverTime),received:performance.now()};
    return data;
  }
  const now=()=>clock?clock.time+performance.now()-clock.received:Date.now();
  window.AppAPI={request,now,
    listRegistrations:()=>request('/me/registrations'),
    getRegistration:id=>request('/me/registrations/'+encodeURIComponent(id)),
    cancelRegistration:id=>request('/me/registrations/'+encodeURIComponent(id)+'/cancel',{method:'POST',body:{}}),
    listHosted:()=>request('/host/dinners'),getHosted:id=>request('/host/dinners/'+encodeURIComponent(id)),
    updateHosted:(id,body)=>request('/host/dinners/'+encodeURIComponent(id),{method:'PATCH',body}),
    cancelHosted:id=>request('/host/dinners/'+encodeURIComponent(id)+'/cancel',{method:'POST',body:{}})};
})();
