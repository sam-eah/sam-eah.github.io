---
title: 'Reactivly: live queries over tRPC and oRPC, without invalidation code'
description: 'The follow-up to my LISTEN/NOTIFY article: how I turned a trigger, a WebSocket and a broadcast into shared, typed live queries, built on Solid signals.'
pubDate: 'Dec 27 2026'
tags: [typescript, postgres, api]
heroImage: '/covers/reactivly-live-queries.svg'
---

In [a previous article](/blog/reactive-db-server-client/), I wired Postgres to the browser with `LISTEN/NOTIFY` and a WebSocket: a trigger fires, the server runs `SELECT *` again and broadcasts the whole table to everyone.

The server fits in 40 lines, and the article ended with a list of next steps: make it type-safe, make it declarative, and group the clients that ask for the same thing. Two days later I started a library to do exactly that. It is called [Reactivly](https://github.com/reactivly/reactivly), and this is what it looks like today.

---

## The problem with broadcasting

The first version breaks as soon as clients stop wanting the same data. Add a search field, and the server has to know who is searching for what, which queries a write affects, and who gets which result.

You can write that by hand. Most of the time it ends up as invalidation code: after this mutation, refresh that list, and that counter, and don't forget the other page. Miss one, and someone looks at stale data. And a write that doesn't go through your app, from a script or a `psql` session, is never seen.

The idea behind Reactivly is that the server already knows all this. A query *reads* a table. If the read is tracked, the way a signal is, nobody has to declare what to invalidate.

---

## Step 1: a query that knows what it reads

```bash
npm install @reactivly/core @solidjs/signals pg
```

A table needs one trigger, so that Postgres says when it is written. The library gives you its SQL, to run once in a migration:

```ts
import { notifyTriggerSql } from "@reactivly/core/pg";

await client.query(notifyTriggerSql("items"));
```

Then declare the query. The tables come from [Drizzle](https://orm.drizzle.team/) here, but a table name works too:

```ts
// state.ts
import { createLiveQuery } from "@reactivly/core";
import { createPgListener } from "@reactivly/core/pg";
import { asc, ilike } from "drizzle-orm";
import { db, items } from "./db";

const listener = createPgListener({ connectionString: process.env.DATABASE_URL! });
const items$ = listener.table(items);

export const searchItems = createLiveQuery(async (search: string) => {
  const table = items$(); // tracked: a write to the table runs this again
  return db
    .select()
    .from(table)
    .where(ilike(table.name, `%${search}%`))
    .orderBy(asc(table.id));
});
```

`items$()` returns the table, and subscribes the query to it at the same time. That is the only line that is not plain Drizzle.

The query lives at module level and takes arguments. There is **one query per distinct argument**, shared by everyone who reads it: that's the grouping I was missing.

---

## Step 2: serve it with the router you already have

Reactivly has no transport of its own. `live()` turns a reactive read into something [oRPC](https://orpc.dev/) and [tRPC](https://trpc.io/) already know how to stream, over WebSocket or SSE:

```ts
// router.ts
import { os } from "@orpc/server";
import { live } from "@reactivly/core";
import { z } from "zod";
import { db, items } from "./db";
import { searchItems } from "./state";

export const router = {
  items: os
    .input(z.string())
    .handler(live(({ input }) => searchItems(input), { patch: "id" })),

  addItem: os
    .input(z.string().min(1))
    .handler(async ({ input }) => {
      await db.insert(items).values({ name: input });
    }),
};
```

Look at `addItem`: it inserts a row, and that's it. It doesn't know that a list exists.

With tRPC, the first procedure becomes `t.procedure.input(z.string()).subscription(live(…))`. The rest is the same.

---

## Step 3: read it in React

```tsx
import { liveOptions, useLive } from "@reactivly/core/react";
import { useState } from "react";
import { orpc } from "./orpc"; // createTanstackQueryUtils(client)

export function Items() {
  const [search, setSearch] = useState("");
  const { value: items, error } = useLive(liveOptions(orpc.items, search), { keepPrevious: true });

  return (
    <>
      <input value={search} onChange={(e) => setSearch(e.target.value)} />
      {error && <p>{error.message}</p>}
      <ul>{items?.map((item) => <li key={item.id}>{item.name}</li>)}</ul>
    </>
  );
}
```

The type of `items` comes from the Drizzle schema, through the router. Typing in the field switches to another live query, and `keepPrevious` shows the old results until the new ones arrive.

---

## What happens on a write

I ran the code above with 200 rows and 50 clients connected over WebSocket: half with an empty search, half searching for "item 1". Then I inserted one row from a separate Postgres connection, outside the app. With everything on one machine:

| | |
|---|---|
| Clients updated | 50 out of 50 |
| SQL queries | 2, one per distinct search |
| Slowest client | 30 ms after the insert |
| Sent to a client | 160 bytes, instead of the whole list (5.8 KB) |

Inserting 50 rows in a single statement also costs 2 queries: notifications that arrive close together are grouped.

The 160 bytes come from `patch: "id"`. The list is sent whole once, then only what changed in it:

```json
{
  "status": "patch",
  "patch": { "key": "id", "added": [[200, { "id": 201, "name": "item 1 from psql" }]] },
  "refreshing": false
}
```

`useLive` applies the patches, so the component never sees them.

---

## Why Solid signals?

Solid was not my first try. I wrote a version with RxJS, but I know that not many people are willing to learn it. It also has the [diamond problem](https://stackblitz.com/edit/rxjs-glitch?file=index.ts) (when two streams derive from the same source and you combine them, one change runs the result twice, the first time with a mix of new and old values), [as well as other issues](https://dev.to/playfulprogramming-angular/i-changed-my-mind-angular-needs-a-reactive-primitive-n2g#oh-yeah-rxjs-actually-sucks-at-that).

Signals don't have that problem, but they were synchronous, and a database query is not. I knew that Ryan Carniato, the author of Solid, was working on async signals, so I waited patiently for the release and followed his [live streams on YouTube](https://www.youtube.com/@ryansolid).

They are now in `@solidjs/signals`, the reactive core of Solid 2, and Reactivly uses it as it is. Tracking reads, re-running what depends on them, cleaning up when nobody is listening: that is what it does all day. It runs on the server, and your frontend can be React or anything else.

It also means that a live value doesn't have to come from a database:

```ts
const [online, setOnline] = createSignal(0);

export const router = {
  online: os.handler(live(online)),
  join: os.handler(() => void setOnline((n) => n + 1)),
};
```

Scope follows the same logic. A signal declared at module level is shared by every client. Created in a connection's own root, it belongs to that client.

### The part Solid could not do

With Solid, the natural way to write this is one async memo per client. In my load tests, it doesn't hold. Async memos invalidated together wait for each other, and a query whose table changes while it runs is dropped and started again. With 1,000 clients and 100 writes per second, the queue kept growing and nobody received anything.

That is why `createLiveQuery` exists. It never has more than one run in flight per query: changes that arrive meanwhile are merged into the next run. Under load, clients get fewer intermediate states, but they always get the latest one.

On my laptop, with 10,000 subscriptions over 20 distinct arguments and about 100 writes per second, that makes around 100 queries per second and a median latency of 200 ms. The [benchmark](https://github.com/reactivly/reactivly/tree/main/bench) is in the repository, including the approaches that failed.

---

## Trade-offs

* **Sharing depends on your arguments.** 10,000 clients with 20 different searches make 20 queries per write. 10,000 clients who each read their own data make up to 10,000. For that case, `listener.table(messages, { by: messages.ownerId, value: user })` only re-runs the queries of the users concerned.
* **Reads after an `await` are not tracked.** Read your tables first, then query. This is true of every signal library, and there is an ESLint rule to catch it.
* **A WebSocket does not wait for slow clients.** What they don't read piles up in the server's memory. `dropSlowClients(wss.clients)` disconnects them.
* **It is young.** The API still changes, and a minor version can break it. Read the changelog before you upgrade.

---

## Conclusion

The pipeline is still the one from the first article: Postgres notifies, Node queries, the client updates. What changed is that nobody has to describe it anymore. The query says what it reads, and the rest follows.

Postgres is not the only source either: there are adapters for SQLite, MySQL and plain files. The [repository](https://github.com/reactivly/reactivly) has complete examples for tRPC and oRPC, with an embedded Postgres, so you can try them without Docker. If you build something with it, or if it breaks, [open an issue](https://github.com/reactivly/reactivly/issues).
