# darkfraggel.github.io

Statisk GitHub Pages-sajt som används som **CDN för mitt Home Assistant-system**.
Inget innehåll här är hemligt – allt är publikt åtkomligt via `https://darkfraggel.github.io/`.

## Varför finns detta repo?

1. **Hosta JS-moduler för Home Assistant** – HA:s frontend kräver att custom cards
   laddas från en källa med korrekta CORS-headers. GitHub *releases/raw* saknar CORS,
   men GitHub Pages fungerar perfekt och överlever IP-byten på lokala enheter.
2. **Tesla Fleet API-nyckel** – Tesla kräver att tredjepartsappar publicerar sin
   publika nyckel på en registrerad domän.

## Filer

| Fil | Används till |
|---|---|
| `power-flow-card-plus.js` | Custom card (v0.6.1, flixlix/power-flow-card-plus) – animerat elflödeskort på HA-dashboarderna |
| `swipe-navigation.js` | Frontend-modul (v1.16.3, zanna-37/hass-swipe-navigation) – svep mellan dashboard-flikar |
| `tibber-price-card.js` | Anpassat elpriskort – Tibberpriser, adaptiv öreskala och dagens GoodWe-prisprioriteringar |
| `tibber-price-card-before-battery-overlay.js` | Återställningskopia av elpriskortet utan färgfält |
| `.well-known/appspecific/com.tesla.3p.public-key.pem` | Publik nyckel för Tesla Fleet API (HA-integrationen för Teslan "Findus") |
| `.nojekyll` | Krävs! Utan den ignorerar GitHub Pages `.well-known/`-katalogen (Jekyll hoppar över dot-mappar) |
| `index.html` | Platshållare, triggade första Pages-deployen |

## Viktigt att veta

- **Radera inte Tesla-nyckeln** – då slutar Tesla Fleet-integrationen i HA att fungera.
- **Uppdatera en JS-modul**: ladda ner nya versionen från projektets GitHub-release
  och ersätt filen här (samma filnamn → HA fortsätter fungera, ev. hård refresh behövs).
- Resurserna är registrerade i HA under *Inställningar → Dashboards → Resurser*.
- Återställ elpriskortet genom att byta dess resurs-URL till `https://darkfraggel.github.io/tibber-price-card-before-battery-overlay.js` och ladda om HA. Använd inte båda kortversionerna som resurser samtidigt.
- Blå fält visar möjliga billiga laddfönster före första dyrtimmen; gröna visar dagens dyraste timmar med urladdningsprioritet. De är inte faktisk drift eller en garanti, och inga morgondagsfält visas.
- Fullständig dokumentation av hela HA-systemet finns lokalt på Macen i `~/Home Assistant/`.

## Relaterade projekt (källor)

- [power-flow-card-plus](https://github.com/flixlix/power-flow-card-plus)
- [hass-swipe-navigation](https://github.com/zanna-37/hass-swipe-navigation)
- [Tesla Fleet-integrationen i HA](https://www.home-assistant.io/integrations/tesla_fleet/)
