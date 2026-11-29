import {createHash} from 'node:crypto';
import {AppError,requireUuid} from '../errors.js';
const iso=value=>new Date(value).toISOString();
const missing=()=>new AppError(404,'NOT_FOUND','This dinner or registration was not found for your account.');
const fail=(code,message)=>new AppError(409,code,message);
const HOURS_36=36*3600000;
const active=rows=>rows.filter(r=>r.status!=='cancelled');
function alias(id){const n=createHash('sha256').update(id).digest().readUInt32BE(0);return `${['Sunny','Curious','Calm','Thoughtful','Friendly','Brave'][n%6]} ${['Owl','Bee','Otter','Fox','Panda','Turtle'][Math.floor(n/6)%6]}`;}
function dietText(preferences,notes){
  const labels={is_vegan:'Vegan',is_vegetarian:'Vegetarian',is_pescatarian:'Pescatarian',has_nut_allergy:'Nut allergy',has_dairy_allergy:'Dairy allergy',has_gluten_restriction:'Gluten restriction'};
  return [...new Set([...Object.keys(labels).filter(k=>preferences?.[k]).map(k=>labels[k]),preferences?.other_notes,notes].filter(Boolean))].join(' · ') || 'None';
}
export function cancellationState(dinner,registration,now){
  const deadline=new Date(dinner.starts_at).getTime()-HOURS_36;
  let reason='',code='';
  if(registration.status==='cancelled'){reason='You have already cancelled this registration.';code='ALREADY_CANCELLED';}
  else if(dinner.status==='cancelled'){reason='The host cancelled this dinner. No action is needed.';code='DINNER_CANCELLED';}
  else if(dinner.status!=='open' || registration.status!=='reserved' || now.getTime()>=new Date(dinner.starts_at).getTime()){reason='This registration can no longer be cancelled.';code='REGISTRATION_CLOSED';}
  else if(now.getTime()>deadline){reason='The 36-hour cancellation deadline has passed.';code='CANCELLATION_DEADLINE';}
  return {canCancel:!reason,reason,code,deadline:new Date(deadline).toISOString()};
}
function eventDto(dinner,rows){
  const current=active(rows);
  return {id:dinner.id,title:dinner.title,category:dinner.topic_category,description:dinner.description,location:dinner.address,arrivalInstructions:dinner.arrival_instructions,
    hostId:dinner.host_id,startAt:iso(dinner.starts_at),endAt:iso(dinner.ends_at),capacity:dinner.guest_capacity,status:dinner.status,cancelled:dinner.status==='cancelled',
    updatedAt:iso(dinner.updated_at),summary:{studentSignups:current.length,seatsReserved:current.reduce((n,r)=>n+1+r.family_seats,0)}};
}
export class DinnersService {
  constructor(repository){this.repo=repository;}
  async actor(userId){return this.repo.transaction(userId,db=>this.repo.profile(db,userId),{readOnly:true});}
  async registrationDto(db,userId,r,now){
    const dinner=await this.repo.dinner(db,r.dinner_id);if(!dinner)throw missing();
    const roster=await this.repo.roster(db,dinner.id),preferences=await this.repo.dietary(db,userId),updates=await this.repo.updates(db,dinner.id);
    return {registration:{id:r.id,eventId:r.dinner_id,status:r.status,registeredAt:iso(r.created_at),statusChangedAt:iso(r.status_changed_at)},
      event:eventDto(dinner,roster),guest:{diet:dietText(preferences,r.dietary_notes),plusOne:r.family_seats>0,familySeats:r.family_seats,plusOneDiet:r.family_dietary_notes || 'Not provided'},
      updates:updates.filter(u=>new Date(u.created_at)>=new Date(r.created_at)).map(u=>({id:u.id,kind:u.kind==='cancelled'?'event-cancelled':u.kind==='details_changed'?'event-updated':'comment',message:u.body,at:iso(u.created_at)})),
      cancellation:cancellationState(dinner,r,now)};
  }
  async list(userId){return this.repo.transaction(userId,async db=>{
    const rows=await this.repo.registrations(db,userId),now=await this.repo.clock(db),items=[];
    for(const r of rows)items.push(await this.registrationDto(db,userId,r,now));
    return {items,serverTime:iso(now)};
  },{readOnly:true});}
  async get(userId,id){requireUuid(id,'Registration ID');return this.repo.transaction(userId,async db=>{
    const r=await this.repo.registration(db,id,userId);if(!r)throw missing();
    const now=await this.repo.clock(db);return {item:await this.registrationDto(db,userId,r,now),serverTime:iso(now)};
  },{readOnly:true});}
  async cancel(userId,id){requireUuid(id,'Registration ID');return this.repo.transaction(userId,async db=>{
    // Lock the dinner first, consistently with host changes and registration writers.
    const found=await this.repo.registration(db,id,userId);if(!found)throw missing();
    const dinner=await this.repo.dinner(db,found.dinner_id,{lock:true});if(!dinner)throw missing();
    const r=await this.repo.registration(db,id,userId,{lock:true});if(!r)throw missing();
    const now=await this.repo.clock(db); // Authoritative clock, obtained after lock waits.
    if(r.status!=='cancelled'){
      const eligibility=cancellationState(dinner,r,now);if(!eligibility.canCancel)throw fail(eligibility.code,eligibility.reason);
      await this.repo.cancelRegistration(db,r.id,now);r.status='cancelled';r.status_changed_at=now;
    }
    // Cancellation and the returned authoritative status commit together; retries are idempotent.
    return {item:await this.registrationDto(db,userId,r,now),serverTime:iso(now)};
  });}
  async hostDto(db,dinner,now){
    const rows=await this.repo.roster(db,dinner.id),dto=eventDto(dinner,rows),current=active(rows);
    const used=new Map();
    dto.participants=current.map(r=>{
      const base=alias(r.id),n=(used.get(base)||0)+1;used.set(base,n);
      return {id:r.id,nickname:n===1?base:`${base} ${n}`,...(dinner.status==='completed'?{name:r.full_name}:{}),
        diet:r.dietary_notes || 'None',plusOne:r.family_seats>0,familySeats:r.family_seats,plusOneDiet:r.family_dietary_notes || 'Not provided'};
    });
    dto.attendance=Object.fromEntries(current.filter(r=>['attended','no_show','excused'].includes(r.status)).map(r=>[r.id,{attended:'present',no_show:'absent',excused:'excused'}[r.status]]));
    dto.cancellationCount=rows.filter(r=>r.status==='cancelled').length;
    dto.canEdit=dinner.status==='open' && new Date(dinner.starts_at)>now;
    return dto;
  }
  async hostList(userId){return this.repo.transaction(userId,async db=>{
    const ids=await this.repo.hosted(db,userId),now=await this.repo.clock(db),items=[];
    for(const {id} of ids)items.push(await this.hostDto(db,await this.repo.dinner(db,id),now));
    return {items,serverTime:iso(now)};
  },{readOnly:true});}
  async hostGet(userId,id){requireUuid(id,'Dinner ID');return this.repo.transaction(userId,async db=>{
    const dinner=await this.repo.dinner(db,id);if(!dinner || dinner.host_id!==userId)throw missing();
    const now=await this.repo.clock(db);return {item:await this.hostDto(db,dinner,now),serverTime:iso(now)};
  },{readOnly:true});}
  async hostChange(userId,id,input,{cancel=false}={}){requireUuid(id,'Dinner ID');return this.repo.transaction(userId,async db=>{
    const dinner=await this.repo.dinner(db,id,{lock:true});if(!dinner || dinner.host_id!==userId)throw missing();
    const now=await this.repo.clock(db);
    if(dinner.status!=='open' || new Date(dinner.starts_at)<=now)throw fail('DINNER_CLOSED','Only upcoming open dinners can be changed.');
    if(cancel){await this.repo.cancelDinner(db,id,now);await this.repo.addUpdate(db,id,'cancelled','The host cancelled this dinner.',now);}
    else{
      const values={title:input?.title,description:input?.description,address:input?.location,starts_at:input?.startAt,ends_at:input?.endAt,guest_capacity:input?.capacity};
      for(const [key,max] of [['title',200],['description',5000],['address',1000]])if(typeof values[key]!=='string'||!values[key].trim()||values[key].length>max)throw new AppError(400,'INVALID_DETAILS','Enter a title, description, and location within the field limits.');
      const start=new Date(values.starts_at),end=new Date(values.ends_at),rows=await this.repo.roster(db,id);
      if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||start<=now||end<=start)throw new AppError(400,'INVALID_TIME','Choose a future start and an end after the start.');
      const reserved=active(rows).reduce((n,r)=>n+1+r.family_seats,0);
      if(!Number.isInteger(values.guest_capacity)||values.guest_capacity<3||values.guest_capacity>10||values.guest_capacity<reserved)throw fail('CAPACITY_CONFLICT','Capacity must be 3–10 and accommodate all reserved seats.');
      values.starts_at=start;values.ends_at=end;values.signup_deadline=new Date(Math.min(new Date(dinner.signup_deadline).getTime(),start.getTime()));
      const changed=[];if(dinner.title!==values.title)changed.push('title');if(dinner.description!==values.description)changed.push('description');if(dinner.address!==values.address)changed.push('location');if(new Date(dinner.starts_at).getTime()!==start.getTime() || new Date(dinner.ends_at).getTime()!==end.getTime())changed.push('date/time');if(dinner.guest_capacity!==values.guest_capacity)changed.push('capacity');
      await this.repo.updateDinner(db,id,values,now);
      if(changed.length)await this.repo.addUpdate(db,id,'details_changed',`The host updated the ${changed.join(', ')}. Review the latest dinner details.`,now);
    }
    return {item:await this.hostDto(db,await this.repo.dinner(db,id),now),serverTime:iso(now)};
  });}
}
