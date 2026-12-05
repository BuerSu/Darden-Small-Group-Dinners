/* Browser-only sample data for the host dashboard and the dinner simulator.
 * No page that reads from the API loads this file. Display helpers live in
 * ../utils/dinner-ui.js, which must load first; this file only adds the
 * sample events and the demo host to window.DinnerUI. */
(() => {
'use strict';
const HOST = 'demo.host@darden.virginia.edu';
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
    {id:'108', hostId:HOST, title:'Life After Darden: Moving Cities', description:'Discuss choosing a new city, building community, and settling into life after the MBA.', category:'Life & Connection', startAt:'2027-01-28T18:30:00-05:00', endAt:'2027-01-28T20:30:00-05:00', location:'Ivy Road Apartments Common Room', capacity:5, participants:[{id:'guest-108-a', name:'Daniel Kim', nickname:'Thoughtful Fox', diet:'Gluten-free', plusOne:false}]}
  ];

const sampleEvents = structuredClone(defaults);

window.DinnerUI = { ...window.DinnerUI, HOST, sampleEvents };
})();
