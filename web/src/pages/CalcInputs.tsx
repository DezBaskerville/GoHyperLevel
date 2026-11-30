import { useT } from '../i18n';
import { useState } from 'react';
import { defaultInput } from '../../../server/services/calc-engine';
import { EST_YEARS, SOLI_FREIGRENZE } from '../../../server/services/calc-tax';
import { Chk, N, NumList, Sec, Sel, T, useCalc } from './CalcKit';

/**
 * The input panel of the Gewinnrechner: seven groups that edit the engine's JSON input field by field. Every number
 * field shows the unit and – as a tooltip – the description of calc-spec.ts; lists (Tarife, Add-ons, Zahlungsarten …)
 * can grow and shrink within the limits of the spec.
 */

const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
const pct = (v: number) => `${Math.round(v * 10) / 10}`.replace('.', ',');

function Remove({ onClick, label, disabled }: { onClick: () => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" className="icon-btn" onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      ✕
    </button>
  );
}

// --- Preismodell -------------------------------------------------------------------------------------------------------

function Plans() {
  const tx = useT('calc');
  const { input, update } = useCalc();
  const plans = input.pricing.plans;
  const total = sum(plans.map((p) => p.mix));
  // Plans fold away (a model with six tariffs is long); the first one starts open.
  const [open, setOpen] = useState<number[]>([0]);
  const move = (i: number, d: number) => {
    update((x) => {
      const j = i + d;
      if (j < 0 || j >= x.pricing.plans.length) return;
      [x.pricing.plans[i], x.pricing.plans[j]] = [x.pricing.plans[j], x.pricing.plans[i]];
      if (x.matrix.plan_index === i) x.matrix.plan_index = j;
      else if (x.matrix.plan_index === j) x.matrix.plan_index = i;
    });
    setOpen([i + d]);
  };
  const price = (v: number) => `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(v)} €`;
  return (
    <>
      {plans.map((pl, i) => (
        <details
          className="calc-plan"
          key={i}
          open={open.includes(i)}
          data-tour={i === 0 ? 'calc-plan-first' : undefined}
          onToggle={(e) => {
            const on = (e.currentTarget as HTMLDetailsElement).open;
            setOpen((o) => (on ? (o.includes(i) ? o : [...o, i]) : o.includes(i) ? o.filter((x) => x !== i) : o));
          }}
        >
          <summary>
            <span className="calc-plan-no">{i + 1}</span>
            <strong>{pl.name || tx("Tarif {v0}", { v0: (i + 1) })}</strong>
            <span className="muted small">
              {price(pl.base_price)}
              {pl.unit_price > 0 ? tx(" + {v0}/Einheit", { v0: (price(pl.unit_price)) }) : ''} · {pct(pl.mix)} {tx("% der Kunden")}</span>
          </summary>
          <div className="calc-plan-body">
            <div className="calc-plan-head">
              <T p={`pricing.plans.${i}.name`} label={tx("Name des Tarifs")} />
              <span className="calc-plan-tools">
                <button type="button" className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label={tx("Nach oben")} title={tx("Nach oben")}>
                  ↑
                </button>
                <button type="button" className="icon-btn" onClick={() => move(i, 1)} disabled={i === plans.length - 1} aria-label={tx("Nach unten")} title={tx("Nach unten")}>
                  ↓
                </button>
                <Remove
                  label={tx("Tarif {v0} entfernen", { v0: (pl.name || i + 1) })}
                  disabled={plans.length < 2}
                  onClick={() => {
                    update((x) => {
                      x.pricing.plans.splice(i, 1);
                      x.matrix.plan_index = Math.min(x.matrix.plan_index, x.pricing.plans.length - 1);
                    });
                    setOpen([0]);
                  }}
                />
              </span>
            </div>
            <div className="calc-grid-f">
              <N p={`pricing.plans.${i}.mix`} label={tx("Kunden-Anteil")} />
              <N p={`pricing.plans.${i}.base_price`} label={tx("Grundpreis")} />
              <N p={`pricing.plans.${i}.included_units`} label={tx("Inklusive Einheiten")} unit={tx("Stück")} />
              <N p={`pricing.plans.${i}.unit_price`} label={tx("Je weitere Einheit")} />
              <N p={`pricing.plans.${i}.cap`} label={tx("Deckel (0 = keiner)")} />
              <N p={`pricing.plans.${i}.setup_fee`} label={tx("Einrichtung einmalig")} />
              <N p={`pricing.plans.${i}.users`} label={tx("Nutzer je Kunde")} unit="Nutzer" />
              <N p={`pricing.plans.${i}.avg_units`} label={tx("Ø Einheiten (0 = Vorgabe)")} unit={tx("Stück")} />
              <N p={`pricing.plans.${i}.extra_cost`} label={tx("Zusatzkosten")} />
              <T p={`pricing.plans.${i}.note`} label={tx("Hinweis")} wide />
            </div>
          </div>
        </details>
      ))}
      <div className="calc-list-foot">
        <button
          type="button"
          className="btn secondary small"
          disabled={plans.length >= 12}
          data-tour="calc-plan-add"
          onClick={() => {
            update((x) => {
              const base = defaultInput().pricing.plans[0];
              x.pricing.plans.push({ ...base, name: `Tarif ${x.pricing.plans.length + 1}`, mix: 10 });
            });
            setOpen((o) => [...o, plans.length]);
          }}
        >
          {tx("+ Tarif hinzufügen")}</button>
        <span className={`small ${Math.abs(total - 100) > 0.5 ? 'calc-warn' : 'muted'}`}>{tx("Summe der Anteile:")}{pct(total)} %{Math.abs(total - 100) > 0.5 ? tx(' – wird auf 100 % hochgerechnet') : ''}</span>
      </div>
    </>
  );
}

function Addons() {
  const tx = useT('calc');
  const { input, update } = useCalc();
  const list = input.pricing.addons;
  return (
    <>
      {list.map((a, i) => (
        <div className="calc-row" key={i}>
          <T p={`pricing.addons.${i}.name`} label={tx("Add-on")} />
          <N p={`pricing.addons.${i}.price`} label={tx("Preis")} />
          <N p={`pricing.addons.${i}.take_rate`} label={tx("Buchen es")} />
          <Chk p={`pricing.addons.${i}.per_unit`} label={tx("je Einheit")} />
          <Remove label={tx("Add-on {v0} entfernen", { v0: (a.name) })} onClick={() => update((x) => void x.pricing.addons.splice(i, 1))} />
        </div>
      ))}
      <button type="button" className="btn secondary small" disabled={list.length >= 12} onClick={() => update((x) => void x.pricing.addons.push({ name: `Add-on ${x.pricing.addons.length + 1}`, price: 19, take_rate: 10, per_unit: false }))}>
        {tx("+ Add-on")}</button>
    </>
  );
}

function PricingSection() {
  const tx = useT('calc');
  return (
    <Sec title={tx("Preismodell")} tour="calc-pricing" open hint={tx("Tarife, Staffeln, Rabatt")}>
      <Sel
        p="pricing.price_basis"
        label={tx("Preise sind")}
        options={[
          ['net', tx('Netto (ohne USt)')],
          ['gross', 'Brutto (inkl. USt)'],
        ]}
      />
      <p className="muted small calc-note">{tx("Pro Tarif: Grundpreis plus Stufenpreis je Einheit über den inklusiven hinaus, begrenzt durch den Deckel. Einheiten sind Standorte, Plätze oder Kunden-Accounts.")}</p>
      <Plans />
      <h4>{tx("Jahreszahlung")}</h4>
      <div className="calc-grid-f">
        <N p="pricing.annual.share" label={tx("Zahlen jährlich")} />
        <N p="pricing.annual.discount" label={tx("Rabatt")} />
      </div>
      <h4>{tx("Add-ons")}</h4>
      <Addons />
    </Sec>
  );
}

// --- Kunden -------------------------------------------------------------------------------------------------------------

function UnitMix() {
  const tx = useT('calc');
  const { input, update } = useCalc();
  const list = input.customers.unit_mix;
  const total = sum(list.map((u) => u.share));
  return (
    <>
      {list.map((_, i) => (
        <div className="calc-row" key={i}>
          <N p={`customers.unit_mix.${i}.units`} label={tx("Einheiten")} unit={tx("Stück")} />
          <N p={`customers.unit_mix.${i}.share`} label={tx("Anteil der Kunden")} />
          <Remove label={tx("Zeile entfernen")} onClick={() => update((x) => void x.customers.unit_mix.splice(i, 1))} />
        </div>
      ))}
      <div className="calc-list-foot">
        <button type="button" className="btn secondary small" disabled={list.length >= 12} onClick={() => update((x) => void x.customers.unit_mix.push({ units: 1, share: 0 }))}>
          {tx("+ Verteilung")}</button>
        {list.length > 0 && <span className={`small ${Math.abs(total - 100) > 0.5 ? 'calc-warn' : 'muted'}`}>{tx("Summe:")}{pct(total)} %</span>}
      </div>
    </>
  );
}

function CustomersSection() {
  const tx = useT('calc');
  return (
    <Sec title={tx("Kunden")} tour="calc-customers" open hint={tx("Anzahl, Kündigungen, Wachstum")}>
      <div className="calc-grid-f">
        <N p="customers.count" label={tx("Zahlende Kunden")} unit="Kunden" />
        <N p="customers.avg_units" label={tx("Ø Einheiten je Kunde")} unit={tx("Stück")} />
        <N p="customers.churn" label={tx("Kündigungen")} />
        <N p="customers.max_lifetime_months" label={tx("Höchste Laufzeit")} />
        <N p="customers.b2b_share" label={tx("Geschäftskunden")} />
        <N p="customers.eu_share" label={tx("Kunden im EU-Ausland")} />
      </div>
      <h4>{tx("Verteilung der Einheiten")}</h4>
      <p className="muted small calc-note">{tx("Genauer als ein Durchschnitt: Deckel und inklusive Einheiten wirken nicht linear. Leer lassen = alle Kunden haben den Durchschnitt.")}</p>
      <UnitMix />
      <h4>{tx("Wachstum (für die Prognose)")}</h4>
      <div className="calc-grid-f">
        <N p="customers.growth.start" label={tx("Kunden zu Beginn")} unit="Kunden" />
        <N p="customers.growth.monthly_new" label={tx("Neukunden pro Monat")} unit="Kunden" />
        <N p="customers.growth.monthly_new_growth" label={tx("Wachstum der Neukunden")} />
        <N p="customers.growth.months" label={tx("Länge der Prognose")} />
      </div>
    </Sec>
  );
}

// --- Umsatzsteuer, Kosten -------------------------------------------------------------------------------------------------

function VatSection() {
  const tx = useT('calc');
  const { input } = useCalc();
  return (
    <Sec title={tx("Umsatzsteuer")} tour="calc-vat" hint={tx("19 / 7 / 0 %, Kleinunternehmer")}>
      <Chk p="vat.kleinunternehmer" label={tx("Kleinunternehmer (§ 19 UStG): keine USt, keine Vorsteuer")} />
      <div className="calc-grid-f">
        <Sel
          p="vat.rate"
          label={tx("Steuersatz Inland")}
          options={[
            ['19', '19 %'],
            ['7', '7 %'],
            ['0', '0 %'],
          ]}
        />
        <N p="vat.eu_b2c_rate" label={tx("USt EU-Privatkunden")} />
        {input.vat.kleinunternehmer && <N p="vat.input_rate" label={tx("Vorsteuer der Einkäufe")} />}
      </div>
      <p className="muted small calc-note">{tx("EU-Firmenkunden zahlen ohne deutsche USt (Reverse Charge), EU-Privatkunden die USt ihres Landes. Zahlungsgebühren fallen auf den Brutto-Betrag an.")}</p>
    </Sec>
  );
}

function Methods() {
  const tx = useT('calc');
  const { input, update } = useCalc();
  const list = input.costs.variable.payment.methods;
  const total = sum(list.map((m) => m.share));
  return (
    <>
      {list.map((m, i) => (
        <div className="calc-plan slim" role="group" aria-label={tx("Zahlungsart {v0}", { v0: (m.label) })} key={i}>
          <div className="calc-plan-head">
            <T p={`costs.variable.payment.methods.${i}.label`} label={tx("Zahlungsart")} />
            <Remove label={tx("{v0} entfernen", { v0: (m.label) })} onClick={() => update((x) => void x.costs.variable.payment.methods.splice(i, 1))} />
          </div>
          <div className="calc-grid-f">
            <N p={`costs.variable.payment.methods.${i}.share`} label={tx("Anteil")} />
            <N p={`costs.variable.payment.methods.${i}.pct`} label={tx("Gebühr in %")} />
            <N p={`costs.variable.payment.methods.${i}.fixed`} label={tx("Fest je Abbuchung")} />
            <N p={`costs.variable.payment.methods.${i}.cap`} label={tx("Höchstgebühr (0 = keine)")} />
          </div>
        </div>
      ))}
      <div className="calc-list-foot">
        <button type="button" className="btn secondary small" disabled={list.length >= 8} onClick={() => update((x) => void x.costs.variable.payment.methods.push({ label: tx('PayPal'), share: 0, pct: 2.99, fixed: 0.39, cap: 0 }))}>
          {tx("+ Zahlungsart")}</button>
        {list.length > 0 && <span className={`small ${Math.abs(total - 100) > 0.5 ? 'calc-warn' : 'muted'}`}>{tx("Summe:")}{pct(total)} %</span>}
      </div>
    </>
  );
}

function CostLine({ p, title }: { p: string; title: string }) {
  const tx = useT('calc');
  return (
    <>
      <h5>{title} {tx("(€ pro Monat)")}</h5>
      <div className="calc-grid-f three">
        <N p={`${p}.per_customer`} label={tx("je Kunde")} unit="" compact />
        <N p={`${p}.per_user`} label={tx("je Nutzer")} unit="" compact />
        <N p={`${p}.per_unit`} label={tx("je Einheit")} unit="" compact />
      </div>
    </>
  );
}

function CostsSection() {
  const tx = useT('calc');
  return (
    <Sec title={tx("Variable Kosten")} tour="calc-costs" hint={tx("Gebühren, Hosting, KI, Support")}>
      <h4>{tx("Zahlungsanbieter")}</h4>
      <Methods />
      <h4>{tx("Kosten, die mit jedem Kunden steigen")}</h4>
      <CostLine p="costs.variable.hosting" title={tx("Hosting")} />
      <CostLine p="costs.variable.ai" title={tx("KI-Token")} />
      <CostLine p="costs.variable.messaging" title={tx("E-Mail/SMS")} />
      <h5>{tx("Support")}</h5>
      <div className="calc-grid-f">
        <N p="costs.variable.support.minutes_per_customer" label={tx("Minuten je Kunde")} />
        <N p="costs.variable.support.hourly_rate" label={tx("Stundensatz")} />
      </div>
      <h5>{tx("Sonstiges")}</h5>
      <div className="calc-grid-f">
        <N p="costs.variable.other.per_customer" label={tx("je Kunde")} />
        <N p="costs.variable.other.pct_of_revenue" label={tx("vom Netto-Umsatz")} />
      </div>
      <h5>{tx("Partner-Provision")}</h5>
      <div className="calc-grid-f">
        <N p="costs.variable.referral.commission_pct" label={tx("Provision")} />
        <N p="costs.variable.referral.share" label={tx("Kunden über Partner")} />
      </div>
      <h5>{tx("App-Store")}</h5>
      <div className="calc-grid-f">
        <N p="costs.variable.app_store.fee_pct" label={tx("Store-Gebühr")} />
        <N p="costs.variable.app_store.share" label={tx("Kunden über den Store")} />
      </div>
    </Sec>
  );
}

function FixedSection() {
  const tx = useT('calc');
  return (
    <Sec title={tx("Fixkosten & Kundengewinnung")} tour="calc-fixed" hint={tx("pro Monat, CAC")}>
      <div className="calc-grid-f">
        <N p="costs.fixed.servers_tools" label={tx("Server & Tools")} />
        <N p="costs.fixed.salaries" label={tx("Gehälter")} />
        <N p="costs.fixed.insurance" label={tx("Versicherungen")} />
        <N p="costs.fixed.marketing" label={tx("Marketing")} />
        <N p="costs.fixed.other" label={tx("Sonstiges")} />
        <N p="costs.fixed.one_time" label={tx("Einmalige Investition")} />
        <N p="costs.cac" label={tx("Kosten je Neukunde (CAC)")} />
      </div>
    </Sec>
  );
}

// --- Steuern ----------------------------------------------------------------------------------------------------------------

const EST_FIELDS: [string, string][] = [
  ['grundfreibetrag', 'Grundfreibetrag'],
  ['zone2_end', 'Ende Zone 2'],
  ['zone3_end', 'Ende Zone 3'],
  ['zone4_end', 'Beginn Reichensteuer'],
  ['y_a', 'Zone 2: Faktor y²'],
  ['y_b', 'Zone 2: Faktor y'],
  ['z_a', 'Zone 3: Faktor z²'],
  ['z_b', 'Zone 3: Faktor z'],
  ['z_c', 'Zone 3: Betrag'],
  ['rate4', 'Spitzensteuersatz (Faktor)'],
  ['sub4', 'Spitzensteuersatz: Abzug'],
  ['rate5', 'Reichensteuersatz (Faktor)'],
  ['sub5', 'Reichensteuersatz: Abzug'],
];

function TaxSection() {
  const tx = useT('calc');
  const { input, set, update } = useCalc();
  const form = input.tax.legal_form;
  const year = input.tax.est.year;
  const builtIn = EST_YEARS[year] && JSON.stringify(EST_YEARS[year]) === JSON.stringify(input.tax.est);
  return (
    <Sec title={tx("Steuern")} tour="calc-tax" hint={tx("ESt, GewSt, KSt – Schätzung")}>
      <p className="calc-disclaimer-s">{tx("Schätzung, keine Steuerberatung. Vereinfacht gerechnet: ohne Verlustvortrag, Kinderfreibeträge und Sonderfälle.")}</p>
      <Sel
        p="tax.legal_form"
        label={tx("Rechtsform")}
        options={[
          ['einzelunternehmen', 'Einzelunternehmen / Freiberufler (Einkommensteuer)'],
          ['kapitalgesellschaft', tx('GmbH / UG (Körperschaftsteuer)')],
          ['keine', tx('Keine Steuern (Ergebnis vor Steuern)')],
        ]}
      />
      {form === 'einzelunternehmen' && (
        <>
          <label className="calc-f" title={tx("2024–2026 sind eingebaut; die Tarifwerte darunter lassen sich bearbeiten")}>
            <span>{tx("Steuerjahr der Tarifwerte")}</span>
            <span className="calc-in">
              <select
                aria-label={tx("Steuerjahr")}
                value={builtIn ? String(year) : 'custom'}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  if (!EST_YEARS[y]) return;
                  update((x) => {
                    x.tax.est = { ...EST_YEARS[y] };
                    x.tax.soli.freigrenze = SOLI_FREIGRENZE[y];
                  });
                }}
              >
                {Object.keys(EST_YEARS).map((y) => (
                  <option key={y} value={y}>
                    {y}
                    {Number(y) === 2026 ? tx(' (aktuell, Steuerfortentwicklungsgesetz)') : ''}
                  </option>
                ))}
                {!builtIn && <option value="custom">{tx("Angepasst")}</option>}
              </select>
            </span>
          </label>
          <div className="calc-grid-f">
            <Chk p="tax.joint" label={tx("Zusammenveranlagung (Splitting)")} />
            <Chk p="tax.church.enabled" label={tx("Kirchensteuer")} />
            {input.tax.church.enabled && <N p="tax.church.rate" label={tx("Kirchensteuersatz")} />}
            <N p="tax.other_income" label={tx("Weitere Einkünfte")} />
            <N p="tax.deductions" label={tx("Weitere Abzüge")} />
            <N p="tax.vorsorge_monat" label={tx("Kranken-/Rentenversicherung")} />
            <N p="tax.soli.rate" label={tx("Soli")} />
            <N p="tax.soli.freigrenze" label={tx("Soli-Freigrenze")} />
          </div>
          <details className="calc-sub">
            <summary>{tx("Tarifwerte § 32a EStG bearbeiten")}</summary>
            <div className="calc-grid-f">
              {EST_FIELDS.map(([k, l]) => (
                <N key={k} p={`tax.est.${k}`} label={tx(l)} />
              ))}
            </div>
            <button type="button" className="btn ghost small" onClick={() => set('tax.est', { ...EST_YEARS[2026] })}>
              {tx("Auf 2026 zurücksetzen")}</button>
          </details>
        </>
      )}
      {form === 'kapitalgesellschaft' && (
        <div className="calc-grid-f">
          <N p="tax.kst.rate" label={tx("Körperschaftsteuer")} />
          <N p="tax.kst.soli_rate" label={tx("Soli auf die KSt")} />
          <N p="tax.kst.distribution_pct" label={tx("Ausschüttung an den Inhaber")} />
          <N p="tax.kst.dividend_rate" label={tx("Steuer auf Ausschüttung")} />
        </div>
      )}
      {form !== 'keine' && (
        <>
          <h4>{tx("Gewerbesteuer")}</h4>
          <Chk p="tax.gewerbesteuer.enabled" label={tx("Gewerbesteuer berechnen (Freiberufler: aus)")} />
          {input.tax.gewerbesteuer.enabled && (
            <div className="calc-grid-f">
              <N p="tax.gewerbesteuer.hebesatz" label={tx("Hebesatz")} />
              <N p="tax.gewerbesteuer.messzahl" label={tx("Messzahl")} />
              {form === 'einzelunternehmen' && <N p="tax.gewerbesteuer.freibetrag" label={tx("Freibetrag")} />}
              <N p="tax.gewerbesteuer.hinzurechnung" label={tx("Hinzurechnungen")} />
              {form === 'einzelunternehmen' && <N p="tax.gewerbesteuer.s35_factor" label={tx("Anrechnung § 35 (Faktor)")} />}
            </div>
          )}
        </>
      )}
    </Sec>
  );
}

// --- Matrix ------------------------------------------------------------------------------------------------------------------

function MatrixSection() {
  const tx = useT('calc');
  const { input } = useCalc();
  const cols = input.matrix.columns;
  return (
    <Sec title={tx("Tabelle (Matrix)")} tour="calc-matrix-settings" hint={tx("Zeilen und Spalten")}>
      <NumList p="matrix.customers" label={tx("Zeilen: Kundenzahlen (mit ; trennen)")} />
      <Sel
        p="matrix.columns"
        label={tx("Spalten")}
        options={[
          ['price', tx('Grundpreise')],
          ['factor', tx('Preisfaktoren')],
          ['plan', tx('Ein Tarif je Spalte')],
        ]}
      />
      {cols === 'price' && <NumList p="matrix.prices" label={tx("Grundpreise je Monat")} max={12} />}
      {cols === 'factor' && <NumList p="matrix.factors" label={tx("Faktoren (1 = aktuelle Preise)")} max={12} />}
      {cols !== 'plan' && input.pricing.plans.length > 1 && (
        <Sel p="matrix.plan_index" label={tx("Tarif, dessen Preis sich ändert")} options={input.pricing.plans.map((p, i): [string, string] => [String(i), p.name || `Tarif ${i + 1}`])} />
      )}
      <N p="matrix.sensitivity_pct" label={tx("Schwankung für die Hebel-Analyse")} />
    </Sec>
  );
}

export function CalcInputs() {
  return (
    <div className="calc-sections" data-tour="calc-inputs">
      <PricingSection />
      <CustomersSection />
      <VatSection />
      <CostsSection />
      <FixedSection />
      <TaxSection />
      <MatrixSection />
    </div>
  );
}
