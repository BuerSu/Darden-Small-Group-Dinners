-- 004: make dinner topics mutually exclusive and collectively exhaustive.
--
-- Two caselet categories overlapped with the others, so they are renamed and
-- defined more narrowly. Hosts pick the dinner's MAIN focus:
--   Career & Professional Life     recruiting, industries, jobs, leadership at work
--   Darden & MBA Life              classes, case method, clubs, sections, school life
--   Ideas, Books & Current Events  books, news, tech/economy trends, big ideas
--   Culture & Global Perspectives  home countries, traditions, languages, identity
--   Hobbies & Interests            sports, arts, music, cooking, travel, games     (was "Interests")
--   Personal Life & Wellbeing      family, partners, health, balance, transitions  (was "Life & Connection")
--   Other                          anything that fits none of the above
--
-- Existing dinners are moved to the new names. One transaction: if any step
-- fails, nothing changes. The same list is in backend/src/services/dinners.service.js
-- and frontend/public/Hosts/Creating-a-dinner-event.html.

BEGIN;

ALTER TABLE dinner_app.dinners DROP CONSTRAINT dinners_topic_category_check;

UPDATE dinner_app.dinners SET topic_category = 'Hobbies & Interests'       WHERE topic_category = 'Interests';
UPDATE dinner_app.dinners SET topic_category = 'Personal Life & Wellbeing' WHERE topic_category = 'Life & Connection';

ALTER TABLE dinner_app.dinners ADD CONSTRAINT dinners_topic_category_check CHECK (topic_category IN (
  'Career & Professional Life',
  'Darden & MBA Life',
  'Ideas, Books & Current Events',
  'Culture & Global Perspectives',
  'Hobbies & Interests',
  'Personal Life & Wellbeing',
  'Other'
));

COMMIT;
