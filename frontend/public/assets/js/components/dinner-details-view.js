/* Shared markup for the dinner details page. The dinner is loaded from the
 * API by pages/dinner-details.js; no dinner data lives in this template.
 */
document.getElementById('dinnerDetailsView').innerHTML = `
<div class="layout">
      <div class="main-column">
        <section class="card event-card" aria-labelledby="eventTheme">
          <div class="card-top">
            <div><p class="eyebrow" id="eventCategory">Your hosted dinner</p><h2 id="eventTheme">Dinner event</h2></div>
            <span class="badge" id="eventStatus" role="status">Loading</span>
          </div>
          <p id="eventDescription" class="section-intro"></p>
          <div class="event-actions">
            <button type="button" class="button" id="updateDinner">Update dinner</button>
            <button type="button" class="button secondary" id="cancelDinner">Cancel dinner</button>
          </div>
          <p id="eventActionNotice" class="section-intro" role="status"></p>
          <div class="meta">
            <div class="meta-row"><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M16 3v4M8 3v4M3 11h18"></path></svg><span id="eventDate"></span></div>
            <div class="meta-row"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"></path><circle cx="12" cy="10" r="2.5"></circle></svg><span id="eventLocation"></span></div>
          </div>
          <hr class="section-rule">
          <div class="capacity-label"><span>Guest sign-ups</span><strong id="capacityCounter"></strong></div>
          <progress id="capacityProgress" max="6" value="0" aria-label="Guest sign-up capacity"></progress>
          <p class="event-notice" id="eventNotice"></p>
        </section>

        <section class="card" aria-labelledby="rosterHeading">
          <div class="section-title"><h2 id="rosterHeading">Guest roster &amp; dietary needs</h2><span class="badge" id="guestCount"></span></div>
          <p class="section-intro">Guests who signed up for this dinner, with dietary needs for each student and their family members.</p>
          <div class="table-wrap">
            <table>
              <caption>Registered guests, dietary requirements, and attendance</caption>
              <thead><tr><th scope="col">Guest</th><th scope="col">Party &amp; dietary needs</th><th scope="col">Attendance</th></tr></thead>
              <tbody id="rosterList"></tbody>
            </table>
          </div>
          <div id="hostCancellations" hidden><h3>Cancelled registrations</h3><div id="cancelledRegistrationList"></div></div>
          <div class="dietary-summary"><strong>Plan for these dietary needs</strong><span id="dietarySummary"></span></div>
        </section>

        <section class="card" id="checkInSection" aria-labelledby="checkInHeading">
          <div class="section-title">
            <div class="checkin-heading"><span class="step-number" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"></path></svg></span><h2 id="checkInHeading">Post-dinner check-in</h2></div>
            <span class="badge" id="checkInBadge">After dinner</span>
          </div>
          <p class="section-intro">Mark each guest as Present, Absent, or Excused Absence.</p>
          <p class="checkin-waiting" id="checkInWaiting"></p>
          <form id="checkInForm" hidden="">
            <div class="attendance-list" id="attendanceList"></div>
            <div class="form-bottom">
              <div class="form-progress"><strong id="attendanceProgress" aria-live="polite"></strong><progress id="checkInProgress" max="1" value="0" aria-label="Guests with attendance recorded"></progress></div>
              <p class="form-help" id="submissionHelp">Choose a status for every guest, then submit your attendance record.</p>
              <button class="button" id="submitCheckIn" type="submit" disabled="" aria-describedby="submissionHelp">Complete attendance check-in<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14m-5-5 5 5-5 5"></path></svg></button>
            </div>
          </form>
          <div class="complete-panel" id="checkInComplete" role="status" hidden="">
            <p class="complete-title"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><path d="m8 12 3 3 5-6"></path></svg>Attendance recorded</p>
            <p id="attendanceSummary"></p>
          </div>
          <p class="form-message" id="checkInMessage" role="alert" hidden=""></p>
        </section>
      </div>

      <aside class="sidebar" aria-label="Hosting guidance">
        <section class="card" aria-labelledby="hostingGuideHeading">
          <h2 id="hostingGuideHeading">A little hosting checklist</h2>
          <ol class="steps">
            <li><span class="step-number" aria-hidden="true">1</span><div><strong>Know who's coming</strong><span>Review sign-ups and dietary needs.</span></div></li>
            <li><span class="step-number" aria-hidden="true">2</span><div><strong>Make room for connection</strong><span>Bring everyone into the conversation.</span></div></li>
            <li><span class="step-number" aria-hidden="true">3</span><div><strong>Close the loop</strong><span>Record attendance after your dinner.</span></div></li>
          </ol>
        </section>
      </aside>
    </div>
<dialog id="editDialog" aria-labelledby="editHeading">
    <h2 id="editHeading">Update dinner</h2>
    <form id="editDinnerForm" class="edit-fields" novalidate="">
      <label>Title <input id="editTitle" required="" maxlength="120"></label>
      <label>Description <textarea id="editDescription" rows="4" required=""></textarea></label>
      <label>Date and time (Eastern Time) <input id="editStartAt" type="datetime-local" step="900" required=""></label>
      <label>Location <input id="editLocation" required=""></label>
      <label>Capacity (minimum 3 guests, maximum 10 guests) <input id="editCapacity" type="number" min="3" max="10" step="1" required=""></label>
      <p id="editError" role="alert" hidden=""></p>
      <div class="event-actions"><button class="button" type="submit">Save changes</button><button class="button secondary" type="button" id="discardUpdate">Discard</button></div>
    </form>
  </dialog>
<dialog id="cancelDialog" aria-labelledby="cancelHeading">
    <h2 id="cancelHeading">Cancel this dinner?</h2>
    <p class="section-intro">This previews the cancelled state. Cancelling has no API yet, so no dinner data will be changed.</p>
    <div class="event-actions"><button class="button secondary" type="button" id="keepDinner">Keep dinner</button><button class="button" type="button" id="confirmCancel">Yes, cancel dinner</button></div>
    <p id="cancelError" role="alert" hidden=""></p>
  </dialog>
`;
