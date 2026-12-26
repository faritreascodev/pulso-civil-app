import "server-only";
import type { Need } from "./catalog";
import { sql } from "./db";

export type Range = { canton?: number; days: number };
export type Count = { label: string; total: number; open: number };

/** Cifras agregadas. Ninguna consulta devuelve datos de una persona. */
export async function analytics({ canton, days }: Range) {
  const scope = sql`r.created_at > now() - make_interval(days => ${days}) and r.status <> 'cancelada' and not r.hidden ${canton ? sql`and r.canton_id = ${canton}` : sql``}`;
  const [kpi, daily, needs, cantons, places, hours, sizes] = await Promise.all([
    sql`select count(*)::int as total, coalesce(sum(people), 0)::int as people,
        count(*) filter (where status = 'abierta')::int as open, count(*) filter (where status = 'resuelta')::int as done,
        count(*) filter (where status = 'abierta' and urgency = 'hoy' and created_at < now() - interval '24 hours')::int as late,
        coalesce(sum(people) filter (where status = 'resuelta'), 0)::int as helped,
        percentile_cont(0.5) within group (order by extract(epoch from first_response_at - created_at) / 60) filter (where first_response_at is not null) as respond,
        percentile_cont(0.5) within group (order by extract(epoch from closed_at - created_at) / 60) filter (where status = 'resuelta') as resolve
      from requests r where ${scope}`,
    sql<{ day: string; created: number; done: number }[]>`
      select to_char(d, 'YYYY-MM-DD') as day,
        (select count(*)::int from requests r where ${scope} and (r.created_at at time zone 'America/Guayaquil')::date = d::date) as created,
        (select count(*)::int from requests r where r.status = 'resuelta' and not r.hidden ${canton ? sql`and r.canton_id = ${canton}` : sql``} and (r.closed_at at time zone 'America/Guayaquil')::date = d::date) as done
      from generate_series((now() at time zone 'America/Guayaquil')::date - ${days - 1}::int, (now() at time zone 'America/Guayaquil')::date, interval '1 day') d order by d`,
    sql<{ need: Need; total: number; open: number }[]>`select n as need, count(*)::int as total, count(*) filter (where r.status = 'abierta')::int as open from requests r, unnest(r.needs) n where ${scope} group by n order by total desc`,
    sql<Count[]>`select c.name as label, count(r.id)::int as total, count(r.id) filter (where r.status = 'abierta')::int as open from cantons c left join requests r on r.canton_id = c.id and ${scope} group by c.id order by total desc, c.name`,
    sql<Count[]>`select l.name || ', ' || c.name as label, count(*)::int as total, count(*) filter (where r.status = 'abierta')::int as open from requests r join places l on l.id = r.place_id and l.approved join cantons c on c.id = r.canton_id where ${scope} group by l.name, c.name order by total desc, label limit 10`,
    sql<{ hour: number; total: number }[]>`select h as hour, (select count(*)::int from requests r where ${scope} and extract(hour from r.created_at at time zone 'America/Guayaquil') = h) as total from generate_series(0, 23) h`,
    sql<{ label: string; total: number }[]>`select case when people <= 2 then '1 a 2' when people <= 5 then '3 a 5' when people <= 10 then '6 a 10' else 'Más de 10' end as label, count(*)::int as total from requests r where ${scope} group by 1 order by min(people)`,
  ]);
  return { kpi: kpi[0]!, daily, needs, cantons, places, hours, sizes };
}

/** Desempeño y uso. Solo para el panel. */
export async function internalAnalytics({ canton, days }: Range) {
  const since = sql`now() - make_interval(days => ${days})`;
  const where = canton ? sql`and canton_id = ${canton}` : sql``;
  const [teams, funnel, notices, groups, devices] = await Promise.all([
    sql<{ name: string; taken: number; done: number; minutes: number | null }[]>`
      select i.name, count(r.id)::int as taken, count(r.id) filter (where r.status = 'resuelta')::int as done,
        percentile_cont(0.5) within group (order by extract(epoch from r.closed_at - r.taken_at) / 60) filter (where r.status = 'resuelta') as minutes
      from institutions i left join requests r on r.institution_id = i.id and r.taken_at > ${since} ${canton ? sql`and r.canton_id = ${canton}` : sql``}
      where i.status = 'approved' group by i.id order by done desc, taken desc, i.name limit 50`,
    sql<{ name: string; visits: number }[]>`select name, count(distinct visit)::int as visits from metrics where at > ${since} group by name`,
    sql<{ channel: string; sent: number; failed: number; waiting: number }[]>`
      select channel, count(*) filter (where status = 'sent')::int as sent, count(*) filter (where status = 'failed')::int as failed, count(*) filter (where status = 'pending')::int as waiting
      from outbox where created_at > ${since} and status <> 'skipped' group by channel order by channel`,
    sql<{ name: string; total: number }[]>`select g as name, count(*)::int as total from requests, unnest(groups) g where created_at > ${since} and not hidden and status <> 'cancelada' ${where} group by g order by total desc`,
    sql<{ device: string; visits: number }[]>`select device, count(distinct visit)::int as visits from metrics where at > ${since} group by device order by visits desc`,
  ]);
  return { teams, funnel: Object.fromEntries(funnel.map((f) => [f.name, f.visits])) as Record<string, number>, notices, groups, devices };
}
