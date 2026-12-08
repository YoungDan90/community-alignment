INSERT INTO public.policies (slug, title, body)
VALUES (
  'dpia',
  'Data protection impact assessment (DPIA) — draft',
  $policy$DRAFT — A starting point only. A DPIA should be completed by the church leadership before (or very soon after) starting to use this system, because it holds special category data (including information about people's beliefs, health and safeguarding). Take advice from a data protection adviser or the ICO's guidance. Anything in [square brackets] needs a decision.

## 1. What we are doing
We use a private online system to record pastoral care and safeguarding concerns about people connected with Alignment Church — members, regular attenders, visitors, and occasionally people who are not part of the church but are involved in a concern. It holds contact details, notes from pastoral visits and calls, safeguarding concerns and follow-up actions, significant dates (for example court dates), uploaded files, and records of DBS checks, training and consents.

## 2. Why we need it
- To care for people well and make sure follow-up is not missed.
- To meet our duty to protect children and adults at risk, and to keep an accurate record of concerns and the action taken.
- To be accountable to trustees and, where required, to statutory agencies.

## 3. Lawful basis
- Ordinary data: legitimate interests of the church in caring for its community [confirm].
- Special category data: processed by a not-for-profit body with a religious aim in relation to its members and people in regular contact with it, and — for safeguarding records — for safeguarding of children and individuals at risk [confirm with adviser].
- People who are not members are only recorded where there is a pastoral or safeguarding need.

## 4. Who can see what
- Only approved pastoral team members who have signed in with two-step verification.
- Safeguarding concerns can be restricted so only safeguarding leads, the person who raised it, and leaders linked to the case can open it.
- Read-only access is available for people who need to see but not change records.
- Every view, change and export is recorded in an activity log that does not contain the content of safeguarding records.

## 5. Risks and how we reduce them
- **Unauthorised access** — invitation-only sign-in, two-step verification, roles, restricted cases, activity log with unusual-activity alerts.
- **Over-sharing** — reports and exports are logged, labelled confidential, and covered by the data handling policy.
- **Keeping data too long** — retention reviews are scheduled a year after someone leaves or is archived; safeguarding records are kept under the safeguarding retention rules [state period].
- **Inaccurate records** — records are factual; the original account of a concern cannot be edited, later information is added to a timeline.
- **Loss of data** — [state backup arrangements; daily backups require a paid plan].
- **Third-party processors** — Supabase (database and file storage), Vercel (hosting), Resend (email). Check each has a data processing agreement and where data is stored [confirm region].

## 6. People's rights
We log requests to see, correct or erase data and respond within one month. Where a safeguarding record exists we may not be able to erase it; we explain why.

## 7. Registration and review
- ICO registration and data protection fee: [confirm done / date].
- Privacy notice given to members and attenders: [confirm].
- This DPIA is reviewed every [12] months, and whenever the system changes significantly.

## 8. Sign-off
Prepared by: [name]  Approved by (trustee/leader): [name]  Date: [date]$policy$
) ON CONFLICT (slug) DO NOTHING;
