# Agentic UX Design — Darden Small Group Dinners (Simple Version)

**Status:** Draft for team review · **Owner:** Hongxu Chen · **Planner task:** "Design agentic UX"
**Framing:** This is a class project. The scope below is deliberately the minimum that demonstrates agentic UX. Everything in §5 is nice-to-have and explicitly out of scope unless the core is finished and the team has spare time.

---

## 1. The idea in one paragraph

Add a small "assistant" panel to the Browse page. A guest types what they want in plain language — *"Find me a dinner this Friday, vegetarian-friendly"* — the assistant searches the dinners already on the page, explains the matches, and prepares a sign-up. The guest confirms before anything happens. That's it.

**One rule:** the assistant proposes, the user confirms. It never signs anyone up, cancels, or sends anything on its own.

## 2. The one core journey

> **Guest:** Find me a dinner this Friday. I'm vegetarian.
>
> **Assistant:** One dinner fits:
> **Books That Changed How I Lead** — Fri 14 Jan, 7:00 PM ET, Pavilion IX, West Lawn · 3 of 6 seats taken · Ideas, Books & Current Events
> It matches your date, and your dietary preference (Vegetarian) will be shared with the host if you register.
>
> **Guest:** Sign me up.
>
> **Assistant:** *(confirmation card)* Sign up for **Books That Changed How I Lead**, Fri 14 Jan 7:00 PM ET — 1 seat. **[Confirm] [Cancel]**
>
> **Guest:** *(confirms)*
>
> **Assistant:** Done — you're on the list. *(In the mock, this is just a toast — nothing is actually saved.)*

If nothing matches: the assistant says so and shows the closest dinners. It never invents a dinner.

## 3. How it's built (mock only)

- One new file: `frontend/public/assets/js/components/agent-panel.js` — a panel on the Browse page, in the existing design system.
- Data: the demo dinners already in the app (`demo-data.js` / the browse page's events). No backend, no Supabase, no login, no LLM, no API calls.
- "Understanding" is simple keyword matching:
  - a weekday or "this week" → filter by date
  - "vegetarian / gluten-free / nut allergy" → note the dietary need
  - a category word (books, career, culture…) → filter by category
  - "sign up / join" + a dinner the assistant just showed → show the confirmation card
- Cost: **$0.** Time: a few hours, most of it styling the panel to match the site.

## 4. The only guardrails that matter at this scale

Demo data is fictional, so this list is short on purpose:

1. Writes always need a confirmation click (the one rule in §1).
2. Don't show a host's full address or a guest's real name in assistant answers — use the same fields the Browse page already shows.
3. If there's no match, say so — don't make one up.

## 5. Nice to have — NOT part of this task

Only if the core above is done, working, and demoed:

- Host assistant (create a dinner by describing it; status Q&A like "who's coming?")
- A real backend agent calling the API / Supabase instead of demo data
- An actual LLM for free-form conversation instead of keyword matching
- More journeys: cancellations, reminders, attendance

## 6. Done looks like this

- [ ] Panel opens on Browse, matches the site's look
- [ ] The §2 journey works end-to-end on demo data, including the confirmation card
- [ ] A no-match request gets an honest "nothing fits" + nearest options
- [ ] Nothing in the existing pages or tests breaks
