/* Browser-only sample data and display helpers. No backend connection. */
(() => {
'use strict';
const TIME_ZONE='America/New_York';
const HOST='demo.host@darden.virginia.edu';
  const defaults = [
    {id:'100', hostId:HOST, status:'completed', attendance:{'guest-100-a':'present','guest-100-b':'absent','guest-100-c':'excused'}, title:'Summer Internship Stories', description:'Share internship experiences and lessons with fellow students.', category:'Career & Professional Life', startAt:'2026-11-02T19:00:00-05:00', endAt:'2026-11-02T21:00:00-05:00', location:'Pavilion IX, West Lawn', capacity:6, participants:[
      {id:'guest-100-a', name:'Alex Morgan', nickname:'Sunny Owl', diet:'Vegetarian', plusOne:false},
      {id:'guest-100-b', name:'Priya Shah', nickname:'Curious Bee', diet:'None', plusOne:true, plusOneDiet:'Nut allergy'},
      {id:'guest-100-c', name:'Jordan Lee', nickname:'Calm Otter', diet:'Gluten-free', plusOne:false}]},
    {id:'99', hostId:HOST, status:'cancelled', cancelled:true, title:'Global Flavors and Travel Stories', description:'An evening of travel stories and conversations about food and culture. This dinner was cancelled before it took place.', category:'Culture & Global Perspectives', startAt:'2026-10-18T18:30:00-04:00', endAt:'2026-10-18T20:30:00-04:00', location:'Ivy Road Apartments Common Room', capacity:6, participants:[
      {id:'guest-99-a',name:'Daniel Kim',nickname:'Thoughtful Fox',diet:'Vegetarian',plusOne:false},
      {id:'guest-99-b',name:'Priya Shah',nickname:'Curious Bee',diet:'None',plusOne:true,plusOneDiet:'Gluten-free'}]},
    {id:'107', hostId:HOST, title:'Books That Changed How I Lead', description:'Bring a book or idea that changed your approach to leadership. We will share stories and practical takeaways.', category:'Ideas, Books & Current Events', startAt:'2027-01-14T19:00:00-05:00', endAt:'2027-01-14T21:00:00-05:00', location:'Pavilion IX, West Lawn', capacity:6, participants:[
      {id:'guest-107-a', name:'Alex Morgan', nickname:'Sunny Owl', diet:'Vegetarian', plusOne:false},
      {id:'guest-107-b', name:'Priya Shah', nickname:'Curious Bee', diet:'Nut allergy', plusOne:true, plusOneDiet:'Gluten-free'},
      {id:'guest-107-c', name:'Jordan Lee', nickname:'Calm Otter', diet:'None', plusOne:false}]},
    {id:'108', hostId:HOST, title:'Life After Darden: Moving Cities', description:'Discuss choosing a new city, building community, and settling into life after the MBA.', category:'Interests, Life & Connection', startAt:'2027-01-28T18:30:00-05:00', endAt:'2027-01-28T20:30:00-05:00', location:'Ivy Road Apartments Common Room', capacity:5, participants:[{id:'guest-108-a', name:'Daniel Kim', nickname:'Thoughtful Fox', diet:'Gluten-free', plusOne:false}]}
  ];

const $=id=>document.getElementById(id);
const sampleEvents=structuredClone(defaults);
const seatCount=e=>e.participants.reduce((n,g)=>n+1+(g.plusOne?1:0),0);
function el(tag,text,className){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;}
function dateText(value){return new Intl.DateTimeFormat('en-US',{timeZone:TIME_ZONE,dateStyle:'medium',timeStyle:'short'}).format(new Date(value))+' ET';}
function easternInput(value){const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)).map(p=>[p.type,p.value]));return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;}


    function easternToUTC(input) {
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) return null;
      const [year,month,day,hour,minute] = input.match(/\d+/g).map(Number);
      const guess = Date.UTC(year,month-1,day,hour,minute);
      const matches = [];
      // Check both DST offsets: reject nonexistent spring-forward times.
      for (const offset of [4,5]) {
        const date = new Date(guess + offset*3600000);
        if (easternInput(date) === input) matches.push(date);
      }
      return matches.length ? matches[0] : null;
    }

window.DinnerUI = { TIME_ZONE, HOST, sampleEvents, seatCount, el, dateText, easternInput, easternToUTC };
})();
