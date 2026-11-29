(() => {
  'use strict';
  const API=window.AppAPI;
  const panel=document.createElement('section');panel.className='connection-panel';panel.setAttribute('aria-label','Connection and account');
  const message=document.createElement('p');message.setAttribute('role','status');message.textContent='Connecting to dinner data…';panel.append(message);
  document.querySelector('header').after(panel);
  const form=document.createElement('form');form.className='sign-in-form';form.hidden=true;
  const emailLabel=document.createElement('label');emailLabel.textContent='Darden email';
  const email=document.createElement('input');email.type='email';email.required=true;email.autocomplete='username';email.className='field-control';emailLabel.append(email);
  const passwordLabel=document.createElement('label');passwordLabel.textContent='Password';
  const password=document.createElement('input');password.type='password';password.required=true;password.autocomplete='current-password';password.className='field-control';passwordLabel.append(password);
  const submit=document.createElement('button');submit.type='submit';submit.className='button';submit.textContent='Sign in';
  form.append(emailLabel,passwordLabel,submit);panel.append(form);
  const logout=document.createElement('button');logout.type='button';logout.className='text-button';logout.textContent='Sign out';logout.hidden=true;panel.append(logout);
  let config;
  const hostPage=['dashboard','details'].includes(document.body.dataset.page);
  async function refresh(){
    try{
      config=await API.request('/config');
      const {profile}=await API.request(hostPage?'/host/account':'/me');
      form.hidden=true;logout.hidden=config.authMode!=='supabase';
      message.textContent=`Connected to PostgreSQL · ${config.authMode==='demo'?'Local sample '+(hostPage?'host':'student')+': ':''}${profile?.full_name || 'Darden account'}`;
    }catch(error){message.textContent=error.message;form.hidden=!(config?.authMode==='supabase' && [401,403].includes(error.status));logout.hidden=true;}
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();submit.disabled=true;
    try{await API.request('/session',{method:'POST',body:{email:email.value,password:password.value}});password.value='';await refresh();window.dispatchEvent(new Event('sessionchange'));}
    catch(error){password.value='';message.textContent=error.message;}
    finally{submit.disabled=false;}
  });
  logout.addEventListener('click',async()=>{try{await API.request('/session',{method:'DELETE'});await refresh();window.dispatchEvent(new Event('sessionchange'));}catch(error){message.textContent=error.message;}});
  refresh();
})();
