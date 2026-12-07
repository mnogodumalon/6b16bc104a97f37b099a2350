import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { IconAlertTriangle, IconPlus, IconPackage, IconChevronRight } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { WorkList } from '@/components/WorkList';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { ChartWidget, type ChartRow } from '@/components/widgets/ChartWidget';
import { Button } from '@/components/ui/button';
import type { Lagerartikel, Mitarbeiter } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import { formatDate } from '@/lib/formatters';
import { useClock, gruss, namen } from '@/lib/polish';
import { tx, appLabel } from '@/i18n';

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { mitarbeiter, lagerartikel } = data;
  const crud = useEntityCrud(data);
  const enrichedEntnahmen = crud.enriched.entnahmen;
  const clock = useClock();
  const todayKey = format(clock, 'yyyy-MM-dd');
  const [onlyToday, setOnlyToday] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const artikelById = useMemo(() => new Map(lagerartikel.map(a => [a.record_id, a])), [lagerartikel]);

  const isLow = (a: Lagerartikel) =>
    a.fields.mindestbestand != null && (a.fields.bestand ?? 0) <= a.fields.mindestbestand;
  const ratio = (a: Lagerartikel) => {
    const min = a.fields.mindestbestand;
    if (!min) return Number.POSITIVE_INFINITY;
    return (a.fields.bestand ?? 0) / min;
  };

  const sortedArtikel = useMemo(
    () => [...lagerartikel].sort((a, b) => ratio(a) - ratio(b) || (a.fields.bezeichnung ?? '').localeCompare(b.fields.bezeichnung ?? '')),
    [lagerartikel],
  );
  const lowArtikel = sortedArtikel.filter(isLow);
  const okCount = lagerartikel.length - lowArtikel.length;

  const sortedEntnahmen = useMemo(
    () => [...enrichedEntnahmen].sort((a, b) => (b.fields.zeitpunkt ?? b.createdat).localeCompare(a.fields.zeitpunkt ?? a.createdat)),
    [enrichedEntnahmen],
  );
  const heute = sortedEntnahmen.filter(e => (e.fields.zeitpunkt ?? '').startsWith(todayKey));
  const entnahmenShown = onlyToday ? heute : sortedEntnahmen;

  const unitOf = (a?: Lagerartikel) => a?.fields.einheit?.label ?? '';

  const artikelRows = useMemo<ChartRow<Lagerartikel>[]>(
    () => lagerartikel.map(a => ({ id: `lagerartikel:${a.record_id}`, data: a })),
    [lagerartikel],
  );
  const mitarbeiterRows = useMemo<ChartRow<Mitarbeiter>[]>(
    () => mitarbeiter.map(m => ({ id: `mitarbeiter:${m.record_id}`, data: m })),
    [mitarbeiter],
  );

  const openNewEntnahme = () => crud.entnahmen.openCreate({ zeitpunkt: format(clock, "yyyy-MM-dd'T'HH:mm") });

  let context: string;
  if (lagerartikel.length === 0) {
    context = tx`Richte dein Lager ein — lege den ersten Artikel an.`;
  } else if (lowArtikel.length > 0) {
    context = tx`Nachbestellen: ${namen(lowArtikel.map(a => a.fields.bezeichnung ?? ''), 3)}.`;
  } else if (heute.length > 0) {
    context = tx`Heute entnommen: ${namen(heute.map(e => e.artikelName), 3)} — alle Bestände im grünen Bereich.`;
  } else if (sortedEntnahmen.length > 0) {
    context = tx`Zuletzt entnahm ${sortedEntnahmen[0].mitarbeiterName}: ${sortedEntnahmen[0].artikelName}. Alle Bestände sind ausreichend.`;
  } else {
    context = tx`Alle Bestände sind ausreichend — noch keine Entnahme erfasst.`;
  }

  const visibleArtikel = showAll ? sortedArtikel : sortedArtikel.slice(0, 8);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{context}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {crud.entnahmen.canWrite && (
            <Button onClick={openNewEntnahme}>
              <IconPlus size={16} className="shrink-0" />
              {tx('Entnahme erfassen')}
            </Button>
          )}
          {crud.lagerartikel.canWrite && (
            <Button variant="outline" onClick={() => crud.lagerartikel.openCreate({})}>
              <IconPackage size={16} className="shrink-0" />
              {tx('Neuer Artikel')}
            </Button>
          )}
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          lagerartikel.length === 0 ? (
            <HeroBanner
              tone="primary"
              icon={<IconPackage size={18} />}
              action={{ label: tx('Ersten Artikel anlegen'), onClick: () => crud.lagerartikel.openCreate({}) }}
            >
              {tx('Noch keine Artikel im Lager — lege Werkzeug, Ersatzteile und Material an.')}
            </HeroBanner>
          ) : lowArtikel.length > 0 ? (
            <HeroBanner
              icon={<IconAlertTriangle size={18} />}
              action={{ label: tx('Bestand anpassen'), onClick: () => crud.lagerartikel.openEdit(lowArtikel[0]) }}
            >
              <b>{namen(lowArtikel.map(a => a.fields.bezeichnung ?? ''), 3)}</b>{' '}
              {lowArtikel.length === 1
                ? tx`ist auf oder unter dem Mindestbestand (${lowArtikel[0].fields.bestand ?? 0} von mind. ${lowArtikel[0].fields.mindestbestand ?? 0}).`
                : tx`sind auf oder unter dem Mindestbestand.`}
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Entnahmen heute')}
              value={heute.length}
              tone={heute.length > 0 ? 'primary' : 'default'}
              onClick={() => setOnlyToday(v => !v)}
              active={onlyToday}
            />
            <StatStripItem
              title={tx('Über Mindestbestand')}
              value={`${okCount} / ${lagerartikel.length}`}
              tone={lowArtikel.length === 0 ? 'success' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <div className="overflow-hidden rounded-[27px] bg-card px-6 py-5 shadow-lg">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                {tx('Bestand je Artikel')}
              </h2>
              {sortedArtikel.length > 8 && (
                <Button variant="ghost" size="sm" onClick={() => setShowAll(v => !v)}>
                  {showAll ? tx('Weniger anzeigen') : tx('Alle anzeigen')}
                </Button>
              )}
            </div>
            {visibleArtikel.length === 0 ? (
              <p className="text-sm text-muted-foreground">{tx('Noch keine Artikel angelegt.')}</p>
            ) : (
              <ul className="divide-y divide-border">
                {visibleArtikel.map(a => {
                  const bestand = a.fields.bestand ?? 0;
                  const min = a.fields.mindestbestand;
                  const low = isLow(a);
                  const pct = min ? Math.min(100, Math.round((bestand / (min * 2)) * 100)) : 100;
                  return (
                    <li key={a.record_id}>
                      <button
                        type="button"
                        onClick={() => crud.lagerartikel.openDetail(a)}
                        className="flex w-full min-w-0 items-center gap-3 py-3 text-left hover:bg-muted/50"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{a.fields.bezeichnung}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {[a.fields.kategorie?.label, a.fields.lagerort, a.fields.artikelnummer].filter(Boolean).join(' · ')}
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-sm font-semibold tabular-nums">
                            {bestand} {unitOf(a)}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {min != null ? tx`Min. ${min}` : tx`kein Minimum`}
                            {low ? <span className="font-medium"> · {tx('nachbestellen')}</span> : null}
                          </div>
                        </div>
                        <IconChevronRight size={16} className="shrink-0 text-muted-foreground" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        }
        aside={
          <>
            <WorkList
              title={onlyToday ? tx('Entnahmen heute') : tx('Letzte Entnahmen')}
              items={entnahmenShown.map(e => {
                const art = artikelById.get(extractRecordId(e.fields.artikel) ?? '');
                return {
                  id: e.record_id,
                  title: e.artikelName,
                  secondLine: (
                    <span className="text-muted-foreground">
                      {e.mitarbeiterName} · {e.fields.menge ?? 0} {unitOf(art)}
                      {e.fields.zeitpunkt ? ` · ${formatDate(e.fields.zeitpunkt)}` : ''}
                    </span>
                  ),
                };
              })}
              onItemClick={id => {
                const r = enrichedEntnahmen.find(x => x.record_id === id);
                if (r) crud.entnahmen.openDetail(r);
              }}
              max={6}
              empty={{
                text: tx('Noch keine Entnahme erfasst — per QR-Code im Lager oder hier.'),
                action: crud.entnahmen.canWrite ? { label: tx('Entnahme erfassen'), onClick: openNewEntnahme } : undefined,
              }}
            />
            <ChartWidget<Lagerartikel>
              title={tx('Bestand je Kategorie')}
              rows={artikelRows}
              dimension={{ kind: 'category', accessor: r => r.data.fields.kategorie, label: tx('Kategorie') }}
              measure={{ aggregate: 'sum', label: tx('Bestand'), value: r => r.data.fields.bestand ?? null, format: 'number' }}
            />
            <ChartWidget<Mitarbeiter>
              title={tx('Mitarbeiter je Fachrichtung')}
              rows={mitarbeiterRows}
              dimension={{ kind: 'category', accessor: r => r.data.fields.fachrichtung, label: tx('Fachrichtung') }}
              measure={{ label: appLabel('mitarbeiter') }}
            />
          </>
        }
      />
      {crud.surfaces}
    </div>
  );
}
