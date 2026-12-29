# Industry map: the direction after the first campaign

The user's direction of 2026-12-29. Not built, and each stage needs the user's go-ahead. Build one stage at
a time, for one industry in one city first.

The map becomes a model of whole markets that answers three questions: who is in this market, how do they
relate and compete, and where can we sell? The three primary tabs are Map, Database and Outlook (outreach).

## Decided

- **Hybrid map.** The geographic map opens first. Select an industry, then switch to a network view.
- **An industry is a record:** industry, sub-industry, market, company. Never only a text field. A company
  can be in more than one market, and keeps one record from prospect to client.
- **Ten industries to start:** real estate, property management, insurance, fitness and wellness,
  healthcare, home services, hospitality, automotive, e-commerce and retail, tourism and experiences.
  The app has data for two: fitness and wellness (with med spas), and e-commerce and retail.
- **Six connections:** competitor, parent or subsidiary, partner, supplier or customer, same market, similar
  business model. Each stores its reason. Ownership, partners and customers need a public source and a date;
  the others are labelled as estimates. No reason, no line.
- **The company card becomes a report:** profile, digital presence, competitive position, marketing
  strategy, advantages and weaknesses, our opportunity. Observed and inferred stay apart.

## Stages

| Stage | What | Now |
|---|---|---|
| 0–10 | Industry records and database | Four types in `lib/segments.ts`, no records |
| 10–20 | Map and industry filters | Country, type, size, fit, status; two of ten industries |
| 20–30 | Cards and contacts | Built; few websites name a decision-maker |
| 30–40 | Digital presence | Ad tags and links only |
| 40–50 | Competitors and connections | Not built |
| 50–60 | AI company reports | Not built; needs an AI provider |
| 60–70 | Pitches by industry | One opening question for each type |
| 70–80 | Templates and drafts | Built with Gmail |
| 80–90 | Relationship management | Clients page; no owner for each relationship, no reply reading |
| 90–100 | Campaign analytics and learning | Not built |

## Limits

- Social networks do not allow reading by machine. A person records what they see, or an official API does.
- Ownership usually needs a business register. Until then it is not known.
- Two founders in two countries need one shared database: hosting and sign-in come before stage 80.

## Open questions

The first industry, whether the mailbox is Microsoft Outlook or Gmail, and where to host.
