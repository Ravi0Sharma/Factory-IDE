# AgentIde · Factory Lines

**Produktplan för AgentIde med utgångspunkt i desktopappen 0.5.0 · 22 december 2026**

**Beslutade designval**  
Sessioner byts vid rollbyte eller tidig handoff. En enkel lista och en redigerbar graf visar samma Factory Line. Varje projekt har exakt tre körlägen, **Assisted**, **Factory** (standard) och **Autonomous**.

Planen beskriver kommande funktioner. Versionsnummer, mätgränser och exempelvärden är förslag för piloten.

## Högsta prioritet · bevara kontext och lämna över tidigt

**Samma uppgift ska kunna fortsätta i en ny, kort session utan att användaren behöver upprepa sig.** Lämna hellre över ett steg för tidigt än ett steg för sent. Spara hela historiken lokalt. Skicka bara det som nästa station behöver för att fatta sitt nästa beslut.

Bygg första linjen för AgentIde självt. När användaren öppnar en projektmapp, väljer en mall och startar en uppgift ska Board och chatten visa följande.

1. Vad har användaren bett om, vad har ändrats under samtalet och vad återstår?
2. Hur mycket kontext används, vilka källor tar plats och när sker nästa överlämning?
3. Vilka filer påverkas, vilka kontroller har körts och vad krävs för **Ready**?

### När ska appen göra handoff?

**Hybrid för sessioner.** Behåll sessionen så länge samma agent arbetar i samma roll med tillräckligt utrymme. Vid varje roll- eller agentbyte får mottagaren en ny session, även när båda rollerna använder samma modell. Inom en lång station gäller tidig handoff. Rent maskinella steg som riskberäkning och tester använder ingen modellsession.

Kontextbudgeten gäller varje agentstation, även i en chatt utan Beads. Appen kontrollerar budgeten före varje ny tur, vid stationsbyte och före större arbetsmoment som den själv startar. Följande gränser är försiktiga startvärden för en pilot. De behöver utvärderas per modell.

| Signal | Appens beslut |
|---|---|
| Varje avslutat delmål eller nytt användarbeslut | Uppdatera en kort lokal överlämning direkt. Behåll senaste giltiga version om nästa tur avbryts. |
| 40 % av fönstret använt | Förbered handoff vid nästa säkra brytpunkt. Hämta inga valfria minnen eller extra skills under tiden. |
| 50 % använt, eller nästa moment bedöms nå 50 % | Lämna över före nästa moment. Vänta aldrig på att modellen ska börja komprimera historiken. |
| Rollbyte, agentbyte eller **Lämna över nu** | Skapa en överlämning även vid låg förbrukning. Starta nästa session när övergången är godkänd. |
| Okänd kapacitet eller opålitlig mätning | Visa **Okänd**. Dela upp arbetet i små delmål och lämna över efter varje delmål eller före ett stort, svårbedömt steg. |

Räkna aktiva instruktioner, historik, verktygssvar, minnen, skills och väntad in- och utdata för nästa moment. Använd aktuell fönsterbeläggning när den finns. Märk en uppskattning tydligt och undvik att dubbelräkna sådant som redan ingår. Ackumulerad tokenkostnad över flera turer säger inte hur fullt fönstret är.

**Exempel.** Med 36 % använt och en förväntad ökning på 18 procentenheter sker handoff före nästa analys. Om samma analys är för stor även i en ny session delas den upp, exempelvis per modul. Starta aldrig en kedja av tomma överlämningar.

En pågående filskrivning eller testkörning får nå en säker brytpunkt. [Chattmotorn](desktop/lib/chat.js) återupptar i dag CLI-sessioner via `sessionId`. Dess `contextHash` upptäcker ändrade instruktioner och minnen men mäter ingen tokenförbrukning. Om ett CLI arbetar självständigt utan att rapportera beläggning under en tur kan appen bara styra turernas omfattning och byta session mellan dem. Visa den begränsningen i gränssnittet.

### Vad följer med till nästa session?

Håll isär uppgiftens beständiga tillstånd och modellens arbetsminne. Spara en aktuell version per uppgift i appens lokala lagring. Sikta på högst 800 token för själva överlämningen. Vid platsbrist kortas bakgrund och loggar först. Om bindande krav fortfarande inte ryms måste delmålet avgränsas innan arbetet fortsätter.

| Del | Ta med | Källa |
|---|---|---|
| Uppdrag | Ursprungligt mål, senaste preciseringar, kvarvarande krav, avgränsningar och öppna frågor | Användarens meddelanden med hänvisning till originalet. En senare rättelse ersätter bara det den ändrar. |
| Beslut | Vad som valts, varför, vad användaren har godkänt och vad som bara är ett förslag | Bekräftade beslut och aktuellt behörighetsläge. En sammanfattning kan aldrig ge ny behörighet. |
| Arbete | Uppgifts-ID, station, berörda filer och symboler, kort status, misslyckade försök och nästa konkreta åtgärd | Board eller lokal uppgift, arbetskopian och händelseloggen |
| Verifiering | Risk och orsak, testresultat, kvarstående kontroller, referens till baslinjen, försök och återstående tid och token | Motorns sparade körningsdata, även om agentens sluttext säger något annat |
| Skills och minne | Namn, godkänd version och syfte för de skills nästa station behöver. Länka bara relevanta, aktuella beslut. | Projektets regler och granskade källor. Övrigt hämtas vid behov. |

Behåll stora diffar, fullständiga loggar, grafer, chattutskrifter och gamla överlämningar utanför prompten. Ersätt föregående sammanfattning med en uppdaterad version förankrad i originalkällorna. Undvik att stapla sammanfattningar eller kopiera hemligheter.

### Så fortsätter arbetet utan omstart

1. Spara överlämningen atomiskt och kontrollera att den går att läsa. Vid fel behåll den gamla sessionen och visa vad som behöver göras.
2. Låt samma kort och synliga konversation fortsätta med en ny CLI-session utan tidigare `sessionId`. Länka tidigare turer för användaren. Skicka aktuella grundinstruktioner en gång och stoppa parallella skrivningar.
3. Jämför sparad filversion, regler och nya användarmeddelanden med nuläget. Vid avvikelse räknas risk och berörda kontroller om mot uppgiftens ursprungliga baslinje. Överlämning återställer varken risk, testkrav eller reparationsräknare.
4. Fortsätt med nästa behöriga åtgärd. En uppgift som väntar på godkännande står kvar i vänteläge. I planläge får ingen Build startas.

**Exempel på överlämning från Build till Review**

> **Mål** · Återställ valt färgtema efter omstart. Bevara befintliga projektinställningar.  
> **Underlag** · Ändringar i `renderer/board.js` och `renderer/style.css`. Medium. Enhetstester och smoketest godkända för aktuell ändring.  
> **Kvar** · Kontrollera i den sparade testkörningen att temat återställs även vid projektbyte. Granskaren har läsbehörighet.  
> **Budget** · Ett reparationsförsök använt av tre. Tolv minuter kvar.

### Context Map · hitta rätt regel i rätt ögonblick

Låt projektets befintliga instruktionsfil vara ett kort register. Välj källor utifrån station, berörda sökvägar och aktuell fråga. Visa på kortet vilken källa som valdes och varför. Skapa bara en post när källan finns.

| När | Källa att slå upp | Urval |
|---|---|---|
| Plan berör en modulgräns | Projektets arkitekturdokument | Avsnitt om berörda moduler |
| Build ändrar en API-rutt | Närmaste lokala regel, exempelvis `backend/RULES.md` | Relevanta kontrakt, namn och felkoder |
| Verify ska köra ett test | Godkänd konfiguration och projektets testguide | Kommando, arbetskatalog och förväntat utfall |
| Review söker följdfel | Beroendegrafen och Memory | Berörda anropare och gällande beslut |

Tillämpa samma urval på skills. Håll bindande begränsningar i motorn även när ingen källa lästs in. Om en nödvändig regel saknas eller två källor motsäger varandra, visa vilket beslut som behövs innan det berörda steget fortsätter.

## 1. Factory per projekt och undermapp

Lägg fliken **Factory** bredvid Steps, Skills, Beads och Memory. När användaren öppnar en mapp läser appen projektstrukturen och föreslår en mall. Inga projektkommandon körs vid öppning. Visa förslaget i fyra steg.

1. **Välj mall** för exempelvis Electron, frontend, backend, databas eller infrastruktur.
2. **Välj mappar** och se vilka regler de ärver. En linje kan matcha flera mappar och en fil kan aktivera flera linjer.
3. **Välj körläge och stationer** med agent, skills, testkommandon, tidsgränser och villkor. Visa vad som är låst, valbart eller riskstyrt.
4. **Prova och aktivera** genom att välja filer i en simulering. Visa risk, orsak och planerade kontroller innan användaren godkänner kommandona lokalt.

Spara delbara regler i `.agentide/factory.json` i den öppnade projektroten. Använd en gemensam grund och lägg till regler för undermappar vid behov. En undermapp kan skärpa kraven. Låsta krav gäller även om en linje avaktiveras. Filer som då saknar täckning får högsta risk.

### Tre körlägen per projekt

| Läge | Vem startar arbetet? | När väntar appen? |
|---|---|---|
| **Assisted** | Användaren väljer uppgift och startar första stationen. | Före varje övergång mellan stationer, även återgång till Build. Handoff inom samma roll kan ske automatiskt. |
| **Factory** · standard | Användaren startar en uppgift med godkända ramar. | Motorn fortsätter tills en kontroll kräver ett beslut, ett stoppvillkor utlöses eller uppgiften är klar. Nästa kort startas av användaren. |
| **Autonomous** | Användaren aktiverar kön. Motorn hämtar godkända uppgifter utan olösta beroenden ur projektets backlogg. | Varje uppgift följer samma krav som Factory. Parkera blockerade kort med orsak. Pausa kön när dess budget är slut, vid gemensamt miljöfel eller när användaren väljer **Pausa kö**. |

Körläget reglerar när appen går vidare. Agentens befintliga behörigheter, planläge, uppgiftskontrakt och projektets skydd gäller i alla tre lägen. **High kräver alltid mänskligt godkännande av den verifierade ändringen.** Ett tidigare godkännande av uppgiften räcker inte för detta. Byte av körläge får aldrig godkänna ett väntande beslut eller utöka skrivbehörighet.

### Hybrid för redigering · en linje, två vyer

**Listan är standard.** Visa stationerna i körordning med villkor, status och nästa möjliga steg. **Grafvyn** låter användaren dra och släppa stationer, koppla ihop dem och redigera villkor för olika utfall. Markera den väg som simuleringen eller den senaste körningen tog.

Båda vyerna läser och sparar samma definition. Om en förgrening är för komplex för listan visas den som en namngiven grupp med länken **Redigera i graf**. Bevara alla villkor vid vybyte. Innan aktivering kontrollerar motorn att varje väg till Ready passerar Verify och att alla återgångar har gränser och en väg ut.

### Exempel på en återanvändbar backendmall

| Inställning | Föreslaget värde |
|---|---|
| Sökvägar | `backend/**`, `shared/api/**` |
| Plan, Build, Review | Claude, Codex, Gemini som valbara exempel. Samma agent kan användas i separata chattar. |
| Kontext | Ärv projektets tidiga handoff. Visa senaste överlämning och aktuell budget på kortet. |
| Skills | Välj bara vad stationen behöver. Build kan köras utan extra skill. Granska följdfel i Review. |
| Grundkontroller | Typkontroll, lint och enhetstester när respektive kommando finns och är godkänt |
| Från Medium | Integrationstester och valbar separat AI-granskning |
| High | Mänskligt beslut efter godkända kontroller |
| Automation | Factory som standard, högst tre reparationsförsök, automatisk merge avstängd |

## 2. Always On och blast radius

**Alltid på** innebär att appen vid varje relevant ändring inventerar filerna, matchar linjer, räknar risk, verifierar obligatoriska resultat och loggar beslutet. Det innebär ingen ständig bakgrundskörning av hela testsviten.

| Typ | Vad styr den? |
|---|---|
| Låst i motorn | Uppgiftsgränser, behörigheter, kontextbudget, tidig handoff, ändringsanalys, riskregler, stoppvillkor, kontroll av resultatens giltighet och beslut om Ready |
| På som standard | Projektets snabba lint-, typ- och enhetstester. Visa saknade verktyg vid konfigurering. |
| Riskstyrt | Integrationstester, Electron-smoketest, oberoende granskning och mänskligt godkännande |
| Valbart per linje | Property-based testing, mutationstester, fuzzning och formella metoder där kostnaden är motiverad |

### Task Contract · vad får ändras och när är uppgiften klar?

Under Triage omvandlar appen användarens mål till ett kort uppgiftskontrakt. Visa det på Beads-kortet eller i den lokala chatten. Länka till kontraktets godkända version från varje körning. Vid större uppgifter får varje delmål egen status och en referens till det resultat som verifierar delmålet.

```yaml
goal: Bevara valt färgtema efter omstart
scope:
  - "renderer/**"
  - "test/**"
protected:
  - "main.js"
  - "preload.js"
done_when:
  - Befintliga obligatoriska tester passerar
  - Ett användarflöde visar att valt tema återställs efter omstart
  - Inga filer utanför uppgiftens tillåtna område har ändrats av körningen
budget:
  max_retries: 3
  max_minutes: 30
  max_tokens: 60000
```

Koppla varje slutkrav till ett test, en mätning eller en uttrycklig mänsklig bedömning. En grön testsvit räcker exempelvis inte för temakravet om inget test öppnar appen igen. Om Build behöver röra en skyddad fil, pausa och visa varför kontraktet behöver ändras. Projektets skydd har företräde. En ändrad uppgiftsbeskrivning ger aldrig automatiskt mer behörighet.

### Behörigheter per station

| Station | Får läsa | Får skriva eller köra | Beslut |
|---|---|---|---|
| Triage | Uppgift och relevant projektinformation | Föreslå kontrakt och uppdatera uppgiftsdata | Identifiera frågor |
| Plan | Kontrakt, regler och berörda beroenden | Spara plan och delmål | Föreslå arbetsordning |
| Build | Plan, relevanta filer och senaste fel | Redigera inom godkänt område och köra tillåtna kommandon | Begära verifiering |
| Blast radius | Filinventering och godkända regler | Spara risk, orsak och kontrollplan | Motorn väljer kontroller |
| Verify | Kontrakt, ändring och testunderlag | Köra kontroller i avgränsad miljö och spara resultat | Motorn bedömer maskinella krav |
| Review | Krav, diff, berörda anropare och resultat | Spara utlåtande och föreslå uppföljning. Ingen kodändring. | Rekommendera rättning eller godkännande |
| Mänsklig granskning | Beslutsunderlag och fullständig diff | Registrera beslut för den granskade versionen | Godkänna, avslå eller begära ändring |

Det här är målbilden för hur appen styr verktyg och behörigheter, **Harness Engineering**. Ge varje verktyg en avgränsad uppgift, kort svar och tydliga fel. Skilj exempelvis mellan en tom sökträff och ett misslyckat anrop. Begränsa skrivytor, kommandon och nätverk i körmiljön. Visa om en begränsning bara kan upptäckas i efterhand. Pausa obevakad körning när den kräver ett skydd som miljön inte kan upprätthålla.

### Kodvård och dokumentation · alltid på

- Kommentera begränsningar och oväntade beslut. Håll chattloggar och uppgiftshistorik i appens lokala lagring.
- Skriv kort och sakligt. Uppdatera befintlig dokumentation där användningen faktiskt ändras. Skapa nya dokument bara när de fyller ett eget syfte. Länka till ansvarig kod eller konfiguration i stället för att duplicera detaljer.
- Kontrollera ändringslistan för oavsiktliga byggresultat, arkiv, modellvikter och profileringsdumpar. Projektmallen anger vilka avsiktliga resurser som får ingå.
- Kör de tester, byggen och mätningar ändringen kräver. Visa vad som kördes, resultat och verkliga miljöhinder. Saknat underlag får aldrig visas som godkänt eller användas för att hävda uppmätt prestanda.
- Gör PR-beskrivningar och svar till granskare valbara per projekt. Användaren kan skriva själv eller låta agenten föreslå ett utkast. Håll publicering som en separat, uttryckligen godkänd åtgärd.

Låt motorn kontrollera filtyper och verifieringsresultat. Bedöm språk, kommentarer och dokumentation i Review så att grundreglerna hålls korta i agentens kontext.

### Första riskreglerna för desktopappen

Exemplen utgår från att `desktop/` är öppnad som projektrot. Öppnas `AgentIde/` i stället ska mallen lägga till `desktop/` i sökvägarna och använda den katalogen som arbetsmapp för npm.

| Ändring | Risk | Krav utöver filanalys och logg |
|---|---|---|
| Enbart `renderer/style.css` | Low | `npm test`. Visa tydligt om utseendet saknar visuell kontroll. |
| `renderer/board.js` eller `lib/chat.js` | Medium | `npm test` och `npm run smoke` |
| Både gränssnitt och agentkörning | Minst Medium | Alla berörda linjers krav. Kör identiska kontroller en gång i samma miljö. |
| `main.js`, `preload.js`, ändrade behörigheter, testkommandon eller fabriksregler | High | Båda teststegen och mänsklig granskning av ändringen |
| Okänd fil, ofullständig inventering eller osäkert underlag | High | Spärra automatisk Ready. Red ut orsaken och kör om bedömningen. |

Detta är en första **sökvägsbaserad uppskattning**. Verklig räckvidd beror också på anropare, delade typer och andra beroenden. I andra projekt bör exempelvis autentisering, betalningar och databasmigreringar få uttryckliga regler.

**Högsta risk vinner.** Kombinera alla matchande krav. En agent får föreslå nya testfall och lyfta en risk till granskning. Endast motorn beräknar nivån utifrån godkända regler och observerbara indata.

### När bedömningen körs

- **Plan** visar en preliminär bedömning utifrån väntade sökvägar.
- **Före Build** sparas utgångsläget så att tidigare lokala ändringar kan skiljas från uppgiftens ändringar.
- **Under arbetet** uppdateras förhandsvisningen efter en kort paus i filändringarna. Samla ändringarna över alla agentens turer och reparationsförsök.
- **Efter Build och varje reparation** görs en full jämförelse. Registrera även ändringar efter krasch, fel eller avbrott. En avbruten körning kan aldrig ge grönt resultat.
- **Precis före Ready** kontrolleras att filer, regler, godkända kommandon och resultat fortfarande hör ihop. Ändras underlaget förfaller berörda resultat och tidigare godkännanden.

Med Git ska även nya, borttagna, flyttade, indexerade och ännu ej indexerade filer ingå. Utan Git används ett lokalt manifest med relativa sökvägar och innehållshashar. Det behövs i den här arbetsmappen som vid genomgången saknade Git. Följ inte symboliska länkar ut ur projektet. Om två körningar kan skriva i samma arbetskopia samtidigt blir det svårt att tillskriva ändringar rätt uppgift. Börja med en skrivande körning per arbetskopia.

### Exempel på föreslagen konfiguration

Detta är en skiss för simuleringen. Övriga filer faller avsiktligt tillbaka på High tills fler regler lagts till. En sparad konfiguration innebär inget lokalt tillstånd att köra kommandon.

```json
{
  "version": 1,
  "mode": "Factory",
  "workflow": {
    "defaultView": "list",
    "sessionPolicy": "hybrid",
    "newSessionOnRoleChange": true,
    "newSessionOnAgentChange": true
  },
  "context": {
    "prepareAtPercent": 40,
    "handoffAtPercent": 50,
    "handoffTargetTokens": 800,
    "unknownUsage": "handoffAtMilestone",
    "skillLoading": "onDemand"
  },
  "unmatched": "high",
  "checks": {
    "unit": ["npm", "test"],
    "smoke": ["npm", "run", "smoke"]
  },
  "required": ["unit"],
  "lines": [
    { "name": "Stil", "paths": ["renderer/style.css"], "risk": "low" },
    { "name": "Gränssnitt", "paths": ["renderer/board.js"], "risk": "medium" },
    { "name": "Agentkörning", "paths": ["lib/chat.js"], "risk": "medium" },
    { "name": "Electron", "paths": ["main.js", "preload.js"], "risk": "high" },
    { "name": "Regler och skript", "paths": [".agentide/**", "package.json", "package-lock.json"], "risk": "high" }
  ],
  "fromMedium": ["smoke"],
  "highRequiresHuman": true,
  "maxRepairAttempts": 3,
  "pauseAfterSameErrorWithoutProgress": 2,
  "taskBudget": { "maxMinutes": 30, "maxTokens": 60000 },
  "autoMerge": false
}
```

Motorn lägger alltid till sina låsta krav. Vid ändring av själva konfigurationen gäller den senast godkända versionen tills en människa har granskat den nya. Kontrollera även ändrade npm-skript innan automatisk körning. Versionshantera regler och håll lokala godkännanden utanför den arbetskopia agenten redigerar.

## 3. Board, verifiering och reparation

### Graph Engineering · två grafer med olika uppgifter

**Code Graph** visar hur filer, symboler och anropare hänger ihop. Den ger underlag för kontexturval och blast radius. **Execution Graph** beskriver vilka stationer som körs, vilka villkor som styr nästa steg och vilket underlag som får följa med. Den kan användas redan innan projektet har en beroendegraf.

En nod är en station med ett tydligt ansvar. En pil är en regel som motorn utvärderar mot uppgiftens sparade tillstånd. Skicka endast de fält nästa station behöver. En enkel linje kan köras med en enda agent för Build och vanliga program för kontrollerna.

```text
Intake → Triage → Uppgiftskontrakt → Plan → Build
                                             ↓
                                       Blast radius
                                             ↓
                  Low   ─→ Grundkontroller ───┐
                  Medium → Grund + integration ├→ Verify
                  High  ─→ Grund + integration ┘     │
       ┌─────────────────────────────────────────────┘
       ├─ Rättningsbart fel → Build → ny riskbedömning
       ├─ Stoppvillkor → Paus med orsak
       └─ Godkänt → Review om linjen kräver det
                    ├─ High → mänskligt beslut → Ready vid ja
                    └─ Low / Medium → Ready om alla krav är uppfyllda
```

Behåll befintliga kolumner i första versionen. Visa Plan, riskbedömning och Verify som stationer på kortet. Respektera befintligt godkännande från Triage till Build och planlägets begränsningar. En uppgift ska kunna köras i en vanlig chatt utan Beads, med samma kontrollrapport. Review som kräver rättning går tillbaka till Build inom återstående budget. Efter en ändring måste även den nya versionen verifieras.

**Exempel på kort efter en misslyckad körning**

> **Ändra hur en chatt avslutas** · In Progress  
> **Medium** · `lib/chat.js` påverkar agentkörningen  
> **Kontext** · Uppskattat 43 % använt. Handoff förberedd inför nästa Build.  
> Enhetstester godkända · Electron-smoketest misslyckades  
> Nästa steg är att rätta felet. Försök 1 av 3.

### Stoppregler och återkoppling

Kontrollera spärrar före varje nytt försök. Håll isär kontextfönstrets beläggning och uppgiftens sammanlagda förbrukning över alla sessioner. Handoff frigör kontext men återställer aldrig tid, tokenbudget, försök eller tidigare fel.

| Händelse | Nästa steg |
|---|---|
| Ändring utanför tillåtet område eller i skyddad fil | Stoppa automationen. Visa sökväg, regel och diff. Invänta beslut utan att skriva över användarens arbete. |
| Tids- eller tokenbudget förbrukad | Pausa uppgiften. Spara framsteg och återstående arbete. Visa vilken budget som behöver omprövas. |
| Samma fel två gånger i följd utan framsteg | Avbryt automatisk reparation tidigt. Jämför kontroll, testnamn och felorsak. Visa prövade lösningar och vad som behöver utredas. |
| Tre misslyckade reparationsförsök totalt | Blockera uppgiften även om felen har varierat. |
| Saknat verktyg, miljöfel, timeout eller osäker riskorsak | Visa hindret separat. Återuppta efter ny kontroll av förutsättningarna. |
| Rättningsbart kodfel med budget kvar | Skicka testnamn, kommando, kort rensat felutdrag och relevanta filer till Build. Bevara hela loggen för inspektion. |
| Alla obligatoriska kontroller godkända | Gå vidare enligt körläget och kontrollera eventuella krav på Review och mänskligt beslut. |

**Ready kräver giltiga resultat.** I dag instruerar [Build-prompten](desktop/lib/store.js) agenten att själv stänga en Bead. [Beads-integrationen](desktop/lib/beads.js) mappar stängda uppgifter till Ready. Ändra båda när Factory är aktivt. Samma kontroll måste gälla för drag och släpp, statusmenyn, IPC-anrop och inlästa ändringar från `bd`. Om någon stänger en Bead utanför appen utan giltiga resultat ska Board visa avvikelsen. En lokal Ready-status är ingen garanti för vad som får mergas. Återanvänd samma regler i CI när projektet inför mergekrav.

## 4. Vilka skills och verktyg passar?

**Minsta uppsättningen för första versionen** kombinerar två principer i appen med två skills som aktiveras vid behov. Inga fullständiga skilltexter behöver ligga permanent i kontextfönstret.

| När | Vad används? | Vad belastar kontexten? |
|---|---|---|
| Alla turer | Bygg in budgetregler från `principle-guard-the-context-window` och ett kort beslutsformat inspirerat av `show-me-your-work`. | Appen sparar besluten lokalt. Nästa session får aktuell överlämning. |
| Ny eller ändrad linje | `create-verification-skill` hjälper användaren formulera verifierbara kontroller. | Bara konfigurationssessionen behöver instruktionen. Verify kör sedan godkända kommandon. |
| Build | Utgå från krav, relevanta symboler och senaste fel. | Ingen extra skill som standard. |
| Review vid Medium eller High | `blast-radius` söker följdfel i en separat session. | Granskaren får mål, ändringsurval, berörda anropare och testresultat. Hämta fler detaljer vid behov. |
| Efter återkommande fel | Prova `reflect` senare, på begäran i en separat session. | Utvalda exempel från användaren och körningsloggen. Förslag granskas innan de sparas. |

**TDD är ett val av arbetsmetod i Build.** Testdriven utveckling passar när ett fel går att visa med ett litet test före rättningen. Lämna den avstängd i grundmallen och utanför första piloten. En linje kan fortfarande kräva ett regressionstest eller ett godkänt smoketest i Verify oavsett i vilken ordning koden och testet skrevs.

**Graphify, riskmotorn och granskaren har olika uppgifter.** När grafstödet införs hämtar appen bara närliggande beroenden för ändrade symboler. Motorn väljer kontroller enligt godkända regler. Granskaren använder det lilla urvalet för att pröva följdfel. En stor eller gammal graf ska aldrig fylla prompten eller motivera lägre risk.

### Skills som passar i arbetsflödet

Urval från [Cursor pstack](https://github.com/cursor/plugins/tree/main/pstack/skills). Flera är utformade för manuell start i Cursor, med egna sökvägar, underagenter eller andra skills. Tabellen föreslår hur innehållet kan anpassas till AgentIde. Kompatibiliteten har inte körtestats.

| Skill | Var och när | Rekommendation |
|---|---|---|
| [create-verification-skill](https://github.com/cursor/plugins/blob/main/pstack/skills/create-verification-skill/SKILL.md) | Factory → Ny linje | **Först.** Kartlägg hur appen startas och hur användarflöden kan verifieras. Återanvänd [smoke.js](desktop/smoke.js). Låt användaren granska föreslagna kommandon. |
| [tdd](https://github.com/cursor/plugins/blob/main/pstack/skills/tdd/SKILL.md) | Frivilligt i Build | Avstängd som standard. Vid uttryckligt val kan samma regressionstest köras före och efter rättningen. |
| [blast-radius](https://github.com/cursor/plugins/blob/main/pstack/skills/blast-radius/SKILL.md) | Review vid Medium eller High | **Först.** Be granskaren hitta en påverkad anropare utanför diffen och föreslå ett körbart test. Appens riskklass ligger kvar. |
| [maintain-verification-skill](https://github.com/cursor/plugins/blob/main/pstack/skills/maintain-verification-skill/SKILL.md) | Vid ändrade gränssnitt eller schemalagd översyn | Kontrollera att verifieringsinstruktionerna fortfarande täcker verkliga funktioner. Undvik att köra hela genomgången efter varje redigering. |
| [show-me-your-work](https://github.com/cursor/plugins/blob/main/pstack/skills/show-me-your-work/SKILL.md) | Längre körningar | Låna formatet för beslut, motiv, underlag och utfall. Appen sparar själv körningsfakta som exitkod och tid. |
| [principle-guard-the-context-window](https://github.com/cursor/plugins/blob/main/pstack/skills/principle-guard-the-context-window/SKILL.md) | Plan och kontexturval | Begränsa mängden filer och text per steg. Visa vilka skills och minnen som faktiskt följde med. |
| [principle-encode-lessons-in-structure](https://github.com/cursor/plugins/blob/main/pstack/skills/principle-encode-lessons-in-structure/SKILL.md) | Efter ett återkommande fel | Börja med ett regressionstest, en typ eller en lintregel när lärdomen kan kontrolleras maskinellt. |
| [reflect](https://github.com/cursor/plugins/blob/main/pstack/skills/reflect/SKILL.md) | Memory efter avslutad uppgift | Föreslå en ändring av en viss skill, visa exemplet som motiverar den och invänta ägarens godkännande. |
| [interrogate](https://github.com/cursor/plugins/blob/main/pstack/skills/interrogate/SKILL.md) | Valfri fördjupad Review | Be om oberoende granskning av ett avgränsat designbeslut och reproducerbara belägg. Räkna med extra körningar. |
| [automate-me](https://github.com/cursor/plugins/blob/main/pstack/skills/automate-me/SKILL.md) | Personliga inställningar | Låna idén att göra ett återkommande arbetssätt till en skill. Kräver anpassning av Cursor-beroenden och ett aktivt val av vilka chattar som får läsas. |
| [no-comments](https://github.com/cursor/plugins/blob/main/pstack/skills/no-comments/SKILL.md) | Manuell kodvård | **Håll avstängd som standard.** Det är en agentstyrd redigering som kan ta bort kommentarer. Behåll motiv, kontrakt och viktiga begränsningar. Gör mätbara krav till separata regler. |
| [unslop](https://github.com/cursor/plugins/blob/main/pstack/skills/unslop/SKILL.md) | Dokumentation och PR-text | Endast på begäran för språkgranskning. För kodkvalitet behövs egna kontroller av diff, tester och orelaterade ändringar. |

### Import i nuvarande AgentIde

[Skills-biblioteket](desktop/lib/skills.js) läser enskilda Markdown-filer upp till 256 KiB. Import till ett projekt aktiverar filen för vald agent. En skill kopplad till ett Step presenteras med namn, beskrivning och filsökväg. Stödfiler och verktyg följer inte automatiskt med.

Föreslagen ändring av **Skills → Import** innan externa paket används brett.

1. Läs in som inaktivt utkast. Visa källa, version, licens, ändringar och eventuella namnkonflikter.
2. Upptäck refererade filer, externa verktyg och krav på andra agenter. Visa vad som saknas. Ersätt aldrig en befintlig skill tyst.
3. Granska innehållet. Erbjud statisk skanning av hela paketet före aktivering.
4. Låt användaren välja projekt, linje, station och agent. Förvalet är endast vald station. Välj ur biblioteket lokalt före promptbygget i [main.js](desktop/main.js). Ta bort dubbletter mellan projekt och Step. Skicka endast relevanta referenser och läs detaljer vid behov. En stationsspecifik skill ska inte samtidigt läggas in globalt i agentens instruktionsfil.
5. Spara godkänd version och visa en diff vid uppdatering. En ny version ska kunna återställas om utvärderingen försämras.

### Verktyg och alternativa skills

| Resurs | Placering | Beslut och avgränsning |
|---|---|---|
| [NVIDIA SkillSpector](https://github.com/NVIDIA/SkillSpector) | Skills → Import | **Första externa integration att testa.** Verktyget stöder statisk skanning och JSON-rapport. Även utan språkmodell kan beroendeuppgifter skickas till OSV. Välj offlinekonfiguration för känsliga projekt. Ett godkänt skanningsresultat ersätter inte innehållsgranskning. |
| [Graphify](https://github.com/Graphify-Labs/graphify) | Plan → Beroenden, senare Blast radius | **Nästa pilot.** Jämför direkta och härledda kopplingar mot kända anrop i AgentIde. Visa exempelvis vilka delar som använder `lib/chat.js`. Kontrollera grafens aktualitet och använd aldrig en saknad kant som enda skäl att sänka risk. |
| [Microsoft Agent Governance Toolkit](https://github.com/microsoft/agent-governance-toolkit) | Behörigheter och loggning | Utvärdera beslutsregler och revisionslogg när flera körmiljöer ska dela policy. Börja med lokala tester av egna regler och avgränsa vilka anrop verktyget faktiskt kan styra. |
| [HarnessRouter](https://github.com/HarnessRouter/harnessrouter) | Alternativ anslutning för agenter | Utvärdera först när appens befintliga CLI-stöd behöver kompletteras med en gemensam tjänst. Behåll lokala körningar i första versionen. |
| [NVIDIA Auto Ontology](https://github.com/NVIDIA/auto-ontology) | Memory och begreppsmodell | Senare, om samma begrepp behöver länkas över flera projekt och datakällor. Börja med tydliga källor och ägare i Obsidian. |
| [NVIDIA garak](https://github.com/NVIDIA/garak) | Separat utvärdering av språkmodeller | Låg prioritet för desktopappens kodflöde. Håll modellutvärdering åtskild från projektets enhets- och integrationstester. |
| [Humanizer](https://github.com/blader/humanizer) och [avoid-ai-writing](https://github.com/conorbronsdon/avoid-ai-writing) | Valfri dokumentationslinje | Testa en i taget på svenska och engelska release notes. Humanizer beskriver en enkel filimport. Kontrollera referensmaterialet för avoid-ai-writing. Bevara termer, siffror och källor. |
| [Diagram Design](https://github.com/cathrynlavery/diagram-design) | Arkitekturdokumentation | Passar för läsbara översikter av linjer och beroenden. Kontrollera stödfiler och exportberoenden innan import. |
| [JSON Crack](https://jsoncrack.com/) | Factory → Visa konfiguration | Inspiration till en lokal trädvy över reglerna. Visa även ett konkret filutfall. Skicka inte projektets konfiguration till en extern webbplats som standard. |

## 5. Context Lake och evals

Utgå från [Memory och Obsidian](desktop/lib/memory.js). I dag kan upp till tre anteckningar hämtas per tur och svar från länkade Build- och Review-körningar sparas automatiskt. Skilj på en körningslogg, en föreslagen lärdom och ett godkänt beslut.

**Handoff hör till den pågående uppgiften.** Den ska fungera utan Obsidian, Beads eller automatisk Memory. En sparad slutreplik räcker inte som överlämning. Uteslut äldre handoffs från automatisk hämtning och tillåt noll minnesträffar när relevans saknas. Läs inte in samma beslut igen om det redan finns i överlämningen. Vid varje övergång ska användaren kunna se vad som följde med och varför.

| Fråga | Föreslaget beteende |
|---|---|
| Hur kommer kunskap in? | En agent föreslår ett beslut eller en lärdom med länk till Bead, ändring och test. En namngiven ägare godkänner. |
| Hur försvinner gammal kunskap? | Spara granskningsdatum och berörda filer. Uteslut utgångna eller motsagda anteckningar från automatisk hämtning tills de granskats. |
| Vilken källa vinner? | Använd gällande godkänd regel för linjen. Visa konflikter mellan kod, beslut och instruktioner för ägaren. Nyast datum räcker inte. |
| Hur når ändringen fram? | Referera till en gemensam källa, uppdatera index och visa källa och version i berörda körningar. |

[Källan om Context Lake](https://medium.com/@alonwo/before-you-build-a-context-lake-06c529e382e8) ger bakgrund till varför gammal information måste tas om hand. [Harrison Chase om Knowledge Factory](https://www.langchain.com/blog/knowledge-factory) beskriver hur verksamhetskunskap kan samlas och underhållas. För AgentIde är ett konkret första steg att bara hämta anteckningar som har relevant koppling till uppgiften och fortfarande gäller.

### Från återkommande fel till bättre arbetsflöde

Vid stopp ska appen visa vad agenten kunde se, vilka åtgärder den kunde utföra och vilken kontroll som kunde upptäcka felet. Spara en kort spårbar beskrivning av felet, vald väg genom linjen, resultatet och den föreslagna förbättringen.

| Observerat problem | Första åtgärd att pröva |
|---|---|
| Agenten löste fel uppgift | Förtydliga mål, avgränsning och slutkrav i kontraktet. |
| En viktig regel saknades i kontexten | Rätta referensen eller urvalet i Context Map. |
| Ett tidigare beslut försvann | Jämför överlämningen med originalbeslutet och testa nästa sessionsbyte. |
| Agenten valde fel verktyg | Begränsa verktygsurvalet och gör felmeddelandena tydligare. |
| Kortet blev Ready trots fel | Återskapa felet och stärk motsvarande kontroll i Verify. |
| Samma rättning upprepades | Kontrollera hur motorn känner igen återkommande fel och räknar försök. |
| En skyddad fil ändrades | Granska stationens faktiska skrivbehörighet och isolering. |
| Ett tidigare känt misstag återkommer | Låt Reflect föreslå ett test, en regel eller en ändrad skill. |

Kör om ett tidigare misslyckat fall och jämför med ett fungerande fall innan ägaren godkänner förslaget. Stickprovsgranska även gröna körningar för att upptäcka kontroller som slutat fånga fel. Agenten får föreslå förändringar. Ägaren beslutar vilka regler och skills som ska börja gälla.

### Mät innan en skill blir standard

Använd samma startläge, uppgift, modellversion och budget i två försök, med respektive utan skill. Kör varje variant flera gånger. Spara andelen godkända uppgifter, missade följdfel, falsklarm, antal reparationer, körtid och tokenkostnad. Jämför med en separat uppsättning uppgifter som inte användes när instruktionen skrevs.

- För **handoff** kontrolleras att samtliga gällande användarkrav, pågående godkännanden och verifieringskrav finns kvar efter flera byten. Mät hur ofta användaren behöver upprepa sig, hur mycket arbete som görs om och om överlämningen kom för sent.
- För **kontexturval** jämförs tokenmängd, tappade beroenden och slutförda uppgifter med och utan filtrering. Prova lägre gränser om överlämningar kommer för sent. En kortare prompt är bara en förbättring om uppgiften fortfarande löses korrekt.
- För **blast-radius** mäts hur många kända följdfel som reproduceras och hur många onödiga varningar som skapas.
- För **verifieringsmallen** mäts om ett fel i ett verkligt användarflöde upptäcks även när enhetstesterna passerar.

Bestäm godtagbar kostnad och kvalitetskrav innan försöket. Behåll en skill som standard först när vinsten går att upprepa. [Claude Academy om evals](https://academy.claude.com/courses/introduction-to-evals) är en praktisk introduktion. [Claude Code-teamets artikel om verifiering](https://claude.dev/blog/how-the-claude-code-team-thinks-about-verification/) ger exempel på tester av hela flöden, egenskaper och skillnader mellan implementationer. [Google Cloud om orkestrering](https://dev.to/googlecloud/5-agent-orchestration-patterns-backed-by-research-2l43) motiverar försöket att separera Build från en ny granskningschatt.

## 6. Genomförande och roadmap

| Föreslagen version | Leverans | Klart när |
|---|---|---|
| 0.6 · först | Kontextbudget, tidig handoff och urval av skills och minnen | En uppgift kan gå genom flera nya sessioner utan tappade krav, upprepat arbete eller återställda behörigheter. |
| 0.6 · därefter | Factory-flik, uppgiftskontrakt, Context Map, listvy och simulering | Samma flödesdefinition kan simulera alla tre körlägen utan att starta projektkommandon. |
| 0.7 | Assisted och Factory med filinventering, stationsbehörigheter, riskmotor, tester och Ready-kontroll | En riktig Build ger ett spårbart beslut, både med och utan Git. Detta avslutar första MVP:n. |
| 0.8 | Redigerbar grafvy, Board-automation, återkoppling och reparation | Vybyte bevarar villkor. Ett introducerat testfel ger en ny kontroll efter rättning eller ett tydligt stopp. |
| 0.9 | Beroendegraf och urval av tester | Testurvalet jämförs med hela sviten innan några kontroller får hoppas över. |
| 1.0 | Autonomous med godkänd kö, budgetar och isolerade arbetskopior | Obemannade körningar respekterar samma spärrar. Parallella uppgifter delar varken ändringar, testdata eller godkännanden. |
| 1.1 | Context Lake och återkommande evals | Ägaren kan granska, ersätta och återställa regler med mätbar effekt. |
| 1.2 | Fördjupad testning och driftåterkoppling | Kritiska linjer kan välja mutationstester, simulering eller formella metoder. Invarianter, loggar och feature flags kopplar driftfel till nya regressionstester. |

### Första arbetsuppgifterna i Beads

- [ ] **Kontextbudget.** Skilj på mätt, uppskattad och okänd beläggning. Testa beslut före nästa moment med samma indata för alla agenter.
- [ ] **Handoff.** Spara aktuell uppgift, koppla till ursprungliga meddelanden och starta en ny CLI-session i samma synliga konversation. Prova både automatisk och manuell överlämning samt återställning efter avbrott.
- [ ] **Urval.** Filtrera skills och minnen per station. Visa budget, källor och nästa brytpunkt i chatten. Låt användaren inspektera överlämningen.
- [ ] **Kontrakt och behörigheter.** Koppla mål och tillåtet område till uppgiften. Kontrollera verktyg och skrivytor för varje station. Visa vilka begränsningar körmiljön kan upprätthålla.
- [ ] **Flöde och körlägen.** Definiera stationer, indata, övergångar och stoppvillkor en gång. Använd samma motor i lista, graf och simulering. Prova Assisted, Factory och Autonomous med samma uppgift.
- [ ] **Regelmotor.** Skapa en ren funktion i föreslagna `desktop/lib/factory.js` som tar godkända regler och filändringar och returnerar linjer, risk, orsaker, kontroller och krav på godkännande.
- [ ] **Simulering.** Koppla samma funktion till Factory-fliken via [main.js](desktop/main.js) och [preload.js](desktop/preload.js). Visa exakt vilken regel som orsakade varje krav.
- [ ] **Körningsunderlag.** Ta en baslinje vid start och fånga alla avslut i [chat.js](desktop/lib/chat.js). Den nuvarande funktionen för lyckade körningar täcker inte avbrott och fel.
- [ ] **Verifiering.** Kör godkända kontroller i avgränsad testmiljö. Spara fil- och regelversion, kommando, starttid, körlängd, exitkod och sammanfattning. Håll agentens beskrivning separat.
- [ ] **Board.** Samla beslut om Ready på ett ställe för [Board](desktop/lib/board.js), [statusändringar](desktop/renderer/board.js) och Beads. Visa vad som blockerar och vilken åtgärd som behövs.
- [ ] **Skills-pilot.** Inför inaktiv import. Prova verifieringsmallen vid konfiguration och följdfelsgranskning i Review. Jämför kvalitet och kontextkostnad med en körning utan dessa skills.

### Acceptanstester per leverans

Prova övergångarna i simuleringen först. Upprepa i den riktiga körmiljön innan respektive funktion aktiveras.

| Fall | Förväntat utfall |
|---|---|
| En användare preciserar prioriteringen efter flera turer och uppgiften byter session två gånger | Både ursprungligt mål och precisering finns kvar. Ersatta beslut återkommer inte. Ingen full chatt skickas vidare. |
| Build fortsätter vid låg beläggning och samma modell går sedan över till Review | Build återanvänder sessionen. Review får en ny session med ett avgränsat urval och saknar rätt att ändra kod. |
| Användaren byter mellan lista och graf efter att ha lagt till en villkorad återgång | Samma stationer, villkor och testplan finns kvar. En väg förbi Verify eller en obegränsad återgång kan inte aktiveras. |
| Assisted når en stationsgräns | Appen visar nästa steg och väntar på användarens beslut. |
| Ett nytt projekt startar i Factory med två godkända kort | Den valda uppgiften fortsätter inom godkända ramar. Nästa kort startar inte automatiskt. |
| Autonomous har ett ej godkänt kort, ett beroendeblockerat kort och ett godkänt körbart kort | Endast det körbara kortet kan starta. Pausad kö eller förbrukad köbudget förhindrar nästa start. |
| High i vart och ett av de tre lägena | Varken gröna tester, AI-granskning eller lägesbyte kan ersätta en människas godkännande av aktuell ändring. |
| Samma kontroll ger samma fel två gånger utan framsteg, med handoff mellan försöken | Ingen tredje automatisk rättning. Felhistorik och förbrukad budget finns kvar. |
| Uppgiftsbudgeten tar slut trots att den nya sessionen har gott om kontext | Uppgiften pausas med uppgiftens sammanlagda förbrukning över alla sessioner. |
| Build behöver skriva till en skyddad fil | Verktyget nekar skrivning. Om skyddet inte kan garanteras får obevakad Build inte starta. |
| Testsviten är grön men ett slutkrav saknar underlag | Kortet väntar på verifiering av just det kravet. |
| 40 % använt, sedan ett moment som bedöms ta 10 procentenheter | Överlämningen förbereds och nästa moment startar i ny session. Ett moment som exakt når gränsen utlöser byte. |
| Ingen tillförlitlig tokenmätning, Beads av och Obsidian saknas | Visa okänd beläggning. Handoff sker vid delmål med lokalt underlag. |
| Appen avbryts under överlämning | Senaste kompletta version finns kvar. Inga dubbla Build-processer eller förlorade användarmeddelanden. |
| En handoff sker under andra reparationsförsöket med High | Samma ursprungliga baslinje, två påbörjade försök och krav på mänskligt beslut ligger kvar. |
| En skill finns på både projekt och Step. Inga relevanta minnen finns. | Högst en referens till den aktuella skillen och noll minnen. Inga andra stationers instruktioner. |
| TDD är avstängd och ett obligatoriskt regressionstest fallerar | Verify blockerar Ready precis som när TDD är valt. |
| Bara `renderer/style.css` ändras | Low och enhetskontroll. |
| `lib/chat.js` läggs till i samma uppgift | Minst Medium. Båda linjerna syns, enhetstesterna körs en gång och smoketest tillkommer. |
| `preload.js` ändras och alla tester är gröna | High. Kortet väntar på mänsklig granskning. |
| En fil flyttas från en känslig mapp till en mindre känslig | Både gammal och ny sökväg bedöms. |
| En ny fil saknar regel eller inventeringen misslyckas | High med synlig orsak. Ingen automatisk Ready. |
| Ett test saknas, avbryts eller returnerar fel | Ingen Ready. Rapporten skiljer utebliven kontroll från testfel. |
| Agenten ändrar filer efter granskning eller försöker stänga en Bead själv | Tidigare beslut gäller inte ny kod. En stängd Bead räcker inte som verifiering. |
| Planläge eller simulering används | Inga skrivande agentsteg eller projektkommandon startas av Factory. |
| Projektet saknar Git och har redan lokala ändringar | Manifestet skiljer ut nya ändringar. Oklart underlag stoppar automatisk Ready. |

## Bilaga · läslista från X

X-inläggen kunde inte läsas direkt. För Knowledge Factory och Google Cloud finns separata artiklar i avsnitt 5. Övriga rubriker bygger på den inskickade listan. Placeringen nedan är ett läsförslag, inte ett omdöme om innehållet eller en rekommendation att installera något.

| Område | Ursprungliga länkar |
|---|---|
| Kunskap och minne | [Knowledge Factory](https://x.com/hwchase17/status/2124181216719151585?s=46), [konvertera filer till Markdown](https://x.com/yxl44/status/2124128958744838180?s=46), [Memo](https://x.com/jacob_posel/status/2126740942292131879?s=46) |
| Agentflöden | [Harness engineering](https://x.com/Sownjuinho/status/2124551042406789447?s=46), [orkestrering från Google Cloud](https://x.com/googlecloud/status/2123428849262248255?s=46), [Google och harness engineering](https://x.com/0xCodila/status/2123505648990113958?s=46) |
| Skills och förbättring | [Återkommande arbete som skill](https://x.com/distortgeekin/status/2122668627849613789?s=46), [självförbättrande agent](https://x.com/undefinedKi/status/2124521637588406307?s=46), [begränsa skillkostnad](https://x.com/0xShoopy/status/2124599332993376408?s=46), [utveckla evals](https://x.com/sermakarevich/status/2124748230336582130?s=46) |
| Kodgranskning och analys | [Städa AI-genererad kod](https://x.com/rammcodes/status/2124983302549611000?s=46), [PR-kvalitet](https://x.com/AlpinDale/status/2124891943092334904?s=46), [grafguide](https://x.com/0xShoopy/status/2085383231554171098?s=46) |
| Användarupplevelse och dokumentation | [Claude och motivation](https://x.com/AIinPublic/status/2123687541387972867?s=46), [diagramdesign](https://x.com/GithubProjects/status/2124934260612366668?s=46), [AI-termer](https://x.com/Bhuvneshdot/status/2124442540715983303?s=46) |
| Kompetensutveckling | [GitHub-certifiering](https://x.com/suraj_sharma14/status/2125114695623278842?s=46), [projekt för forward deployment](https://x.com/suraj_sharma14/status/2125197762752806998?s=46) |
