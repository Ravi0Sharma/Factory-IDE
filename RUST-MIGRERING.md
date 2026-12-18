# AgentIde till Rust med Factory Lines

**Migreringsplan från AgentIde 0.5.0 · 22 december 2026**

[FACTORY.md](FACTORY.md) styr produktens prioriteringar och acceptanskrav. **Första målet är att en uppgift överlever två sessionsbyten utan tappade krav eller beslut.** Därefter bygger vi simuleringen och verifierar en riktig Build på AgentIde självt. Byte av skrivbordsapp är ett separat leveransbeslut.

Förslaget är att porta befintlig Factory-logik till Rust, använda Tauri 2 som skrivbordsskal och behålla HTML, CSS och JavaScript i `desktop/renderer/`. Electron 0.5.0 förblir referens och reserv under migreringen. Versionsnumren nedan följer [Factory-planens föreslagna leveranser](FACTORY.md#6-genomförande-och-roadmap). De anger ordning och omfattning.

## Leveransordning

R0–R7 betecknar tekniska arbetsområden i tabellen längre ned. Flera av dem behövs redan i första piloten. Följ leveransordningen här och flytta bara de delar som nästa test kräver.

| Leverans | Arbete i Rust och gränssnittet | Bevis innan vi går vidare |
|---|---|---|
| **Förberedelse · R0–R1** | Frys referensfallen för 0.5.0. Starta Tauri med testprofil och spela upp en lokal agentström. | Befintlig startvy fungerar. Vi kan jämföra svar och händelser mot Electron utan att röra användarens projekt. |
| **0.6 först · R2, R5, R3** | Koppla lokal uppgift och chatt till kontextbudget, handoff och urval av skills och minnen. Börja med en lokal chatt utan externa integrationer. | Precisera ett krav, byt session två gånger och avbryt en tredje överlämning. Samma konversation visar aktuella krav, väntande beslut och nästa steg. Testa även utan Beads och Obsidian. |
| **0.6 därefter · R2, R3, R6** | Lägg till Factory-fliken, uppgiftskontrakt, Context Map, listvy och simulering. Använd samma regler för simulering och kommande körning. | Samma filer ger samma risk, motivering och kontrollplan i tre lägen. Öppning och simulering startar noll projektkommandon. |
| **0.7 · R2–R6 · första MVP** | Kör Assisted och Factory med stationsbehörigheter, baslinje, riskbedömning, Verify och gemensamt Ready-beslut. Anslut Board och Beads. | En riktig Build kan följas från kontrakt till beslut både med och utan Git. En lokal chatt utan Beads visar samma kontrollrapport. High väntar på mänskligt beslut. |
| **0.8** | Lägg till grafredigering av samma definition, Board-automation och begränsade reparationer. | Växling mellan vyer bevarar villkor. En felande kontroll leder till ny verifiering efter rättning eller ett motiverat stopp. |
| **0.9** | Prova beroendegrafen för att välja närliggande anropare och tester. | Jämför urvalet med hela sviten innan någon kontroll får hoppas över. En saknad koppling får aldrig ensam sänka risken. |
| **1.0** | Aktivera Autonomous för godkända kort utan olösta beroenden. Isolera arbetskopior, testdata och beslut. | Paus, förbrukad köbudget eller gemensamt miljöfel hindrar nästa start. Samma spärrar gäller som i Factory. |
| **1.1–1.2** | Inför Context Lake och återkommande jämförelser av skills i 1.1. Koppla driftfel till regressionstester och fördjupade kontroller i 1.2. | En ägare kan ersätta och återställa granskade regler. Ett känt fel kan reproduceras och fångas av ett test. |

**R7 kan genomföras när 0.7 och hela kompatibilitetskontrollen är klara.** Senare Factory-funktioner kan då levereras direkt i Rust. Behåll Electron tills den paketerade appen och återgången har provats.

## Första ändringen efter referenstesterna

Bygg en ren Rust-funktion för [beslut om handoff](FACTORY.md#när-ska-appen-göra-handoff). Kör samma tabell för Claude Code, Codex och Gemini CLI före varje tur, stationsbyte och större moment. Skilj på mätt, uppskattad och okänd beläggning. `contextHash` i [chat.js](desktop/lib/chat.js) visar om indata ändrats. Det kan inte mäta hur fullt kontextfönstret är.

| Pilotfall | Förväntat beslut |
|---|---|
| Samma roll och agent, gott om plats | Återanvänd sessionen. |
| 40 % använt | Förbered handoff vid säker brytpunkt. Utelämna valfria minnen och extra skills. |
| 40 % + 10 procentenheter eller 36 % + 18 | Byt före nästa moment när prognosen når minst 50 %. Dela momentet om det är för stort även i en ny session. |
| Ny roll, ny agent eller manuellt byte | Spara handoff även vid låg beläggning. Vänta på eventuellt godkännande innan nästa session startas. |
| Okänd beläggning | Visa **Okänd**. Lämna över efter varje delmål eller före ett stort, svårbedömt moment. Visa om ett CLI endast tillåter byte mellan turer. |

Spara en aktuell överlämning per uppgift efter varje delmål och användarbeslut. Sikta på högst 800 token med hänvisningar till originalkrav, rättelser, beslut, berörda filer, verifiering och nästa åtgärd. Behåll full historik lokalt. Skriv atomiskt, läs tillbaka och behåll senaste giltiga version och session vid fel.

Starta nästa CLI-session utan föregående `sessionId` i samma synliga konversation. Kontrollera nya meddelanden, filer och regler mot ursprunglig baslinje. Bevara behörigheter, riskkrav, väntande beslut, försök och förbrukad tid och tokenbudget. En sammanfattning kan aldrig ge utökad behörighet.

## En Factory-motor i Rust

- **Regler och övergångar.** Porta `assess` till `desktop/src-tauri/src/factory.rs`. Funktionen tar godkända regler och observerade ändringar och returnerar matchande linjer, risk, orsaker, kontroller och krav på beslut. Gör inga processanrop i regelfunktionen.
- **En definition per projekt.** Lista, graf och simulering använder samma körningsgraf i `.agentide/factory.json`. Lista är standard. Undermappar kan skärpa krav. Neka vägar förbi Verify och återgångar utan gräns eller utväg. Lagra lokala godkännanden utanför arbetskopian. Behåll senast godkända regler tills ändringen granskats.
- **Tre lägen.** Assisted väntar vid varje stationsbyte, även återgång till Build. Factory är standard och fortsätter en användarstartad uppgift i taget. Autonomous hämtar nästa godkända kort först när köstödet finns. Lägesbyte får aldrig godkänna ett beslut. Planläge och simulering startar inga skrivande agentsteg eller projektkommandon via Factory.
- **Context Map och skills.** Visa vilka källor som valts per station och varför. Importera skills som inaktiva utkast, granska version och beroenden och prova SkillSpector före aktivering. Undvik dubbla referenser från projekt och Step. Tillåt noll minnesträffar och uteslut gamla överlämningar. Prova `create-verification-skill` vid konfigurering och `blast-radius` i separat Review. Build börjar utan extra skills. TDD är valfritt.

### Befintlig Factory-kod att porta

Frys ett referensfall för varje berörd JavaScript-funktion i R0. Jämför samma indata i Rust innan funktionen byts ut. När koden utvecklas parallellt ska nya anrop och testfall läggas till i jämförelsen. Låt bara en implementation fatta beslut och utföra skrivningar per körning.

| När | Referens i Electron | Test som ska följa med till Rust |
|---|---|---|
| 0.6 · simulering | [factory-config.js](desktop/lib/factory-config.js) och [factory.js](desktop/lib/factory.js) | Läs en äldre v1-konfiguration. Jämför väg genom stationerna, linjer, risk, orsaker och kontroller för samma filer med både `AgentIde/` och `desktop/` som projektrot. |
| 0.7 · arbetskopia | [factory-inventory.js](desktop/lib/factory-inventory.js) och [factory-edits.js](desktop/lib/factory-edits.js) | Behåll lokala ändringar. Agenten föreslår ändringar, appen kontrollerar kontraktet och nekar skyddade sökvägar, tvetydiga träffar och filer som ändrats under arbetet. |
| 0.7 · Verify | [factory-verify.js](desktop/lib/factory-verify.js) och [factory-run.js](desktop/lib/factory-run.js) | Jämför `readyGate` med saknat test, utgången filversion och High före och efter godkännande. Bevara räknare vid omstart. |
| 0.7 · Board och lokal chatt | [factory-service.js](desktop/lib/factory-service.js) | Läs uppgifter under `factory/<sha256(verklig projektsökväg)>/` med nycklar för både Bead och chatt. Bevara avbrottsstatus. Visa externt stängda ärenden utan giltigt underlag i Review. |

### Principer för implementationen

- [Legora om sin backendomskrivning](https://legora.com/engineering/how-we-rewrote-all-legora-backend-code-in-8-weeks-part-1-clean-agentic-code-patterns) beskriver hur de organiserade sin TypeScript-kod. Vi lånar tre ansvar per funktion, tydligt ägarskap och kontroller som går att testa. Deras åtta veckor gäller deras projekt.
- [Ponytail](https://github.com/DietrichGebert/ponytail/blob/main/skills/ponytail/SKILL.md) ger oss en regel för varje ändring. Kartlägg anropare, data, fel och tester. Återanvänd det som fungerar och bygg minsta kompletta del. Börja med ett Rust-paket i `desktop/src-tauri/`. Lägg till moduler vid behov. Undvik en tillfällig brygga mellan Node och Rust, en ny databas och egna ramverk för agenter.

## Gränsen mot gränssnittet

`renderer/app.js` använder `window.agentIde`. Dagens [preload.js](desktop/preload.js) och [main.js](desktop/main.js) har **33 matchande metoder** samt prenumerationerna `onChatEvent` och `onMenu`. Behåll namn, argument, svar, avregistrering och skillnaden mellan avbruten dialog (`null`), lyckad åtgärd (`{ ok: true }`) och fel (`{ error }`).

Lägg till avgränsade anrop för Factory, exempelvis simulering och granskning av ett specifikt resultat. Håll de nya anropen separata från de 33 befintliga. I Tauri laddas en liten adapter före `app.js`. Den översätter anrop till [Tauri-kommandon](https://v2.tauri.app/develop/calling-rust/) och levererar chattdata via en [ordnad kanal](https://v2.tauri.app/develop/calling-frontend/#channels). Menyval går via vanliga händelser. Kontrollera att prenumerationen är aktiv innan första körningen, även när en Build startar automatiskt.

| Ansvar | Exempel när användaren skickar ett meddelande |
|---|---|
| Publik tjänst | Kontrollera att projektet är öppet, att chatten hör dit och att körningen är tillåten. Reservera chatten före första asynkrona arbetet. |
| Privata hjälpfunktioner | Bygg argument och standardindata för vald agent. Tolka en rad från agenten och avgör vilken händelse den ger. |
| Lagring och externa anrop | Läs eller spara en chatt, starta en process eller anropa `bd`. Varje operation har en uppgift. |

Använd Rusts privata moduler för att begränsa åtkomst. Tavlan hämtar ärenden via Beads och startar körningar via chattjänsten. Bara lagringsmodulen skriver profilens JSON. Låt huvudfönstret anropa uttryckligen tillåtna kommandon och kontrollera projektåtkomst i tjänsten vid varje anrop. Begränsa även egna kommandon enligt [Tauris behörighetsmodell](https://v2.tauri.app/security/capabilities/). Ge aldrig gränssnittet ett generellt kommando för att köra program eller skriva valfria filer.

## Tekniska arbetsområden och kompatibilitet

Använd ett separat profilutrymme och tillfälliga projekt. Jämför varje portat användarflöde med 0.5.0. Testa avsiktliga ändringar i Factory mot [produktens acceptansfall](FACTORY.md#acceptanstester-per-leverans).

| Område | Vad som flyttas | Klart när |
|---|---|---|
| **R0 · Lås dagens beteende** | Utgå från [testerna](desktop/test/) och [smoke.js](desktop/smoke.js). Spara anonymiserade indata och förväntade svar för API, profildata och alla tre agenternas utdata. | Referenstesterna går att upprepa. Jämförelsen bortser bara från nygenererade id:n och tider och kontrollerar att referenserna fortfarande stämmer. |
| **R1 · Pilot** | Installera Rust-verktygen i byggmiljön. Starta befintlig renderer i Tauri med en testprofil utan valt projekt. Implementera `getSettings`, `listAgents` och `listProjects`. Spela upp en lokal Codex-ström genom Rust och adaptern i ett test. | Startvyn laddas utan saknade anrop. Rätt agenter och projekt visas. Testet får rätt händelser i rätt ordning och exakt ett `done`. Mät kallstart, minne och tid till första text med samma testdata i båda apparna. |
| **R2 · Profil och chattar** | Flytta [store.js](desktop/lib/store.js) och valideringen i [agents.js](desktop/lib/agents.js). Läs gamla filer först. Lägg sedan till projektval, inställningar, steg och stöd för att skapa, ändra och radera chattar. | En gammal profil kan läsas, ändras i Rust och öppnas igen i Electron. Avbruten skrivning lämnar originalet läsbart. Ogiltigt projekt eller id nekas. |
| **R3 · Projektets filer** | Flytta [skills.js](desktop/lib/skills.js), [memory.js](desktop/lib/memory.js) och [rtk.js](desktop/lib/rtk.js) var för sig. Återanvänd hanteringen av avgränsade textblock för Beads. | Två installationer ger en enda hook. Text utanför appens block finns kvar. Test med två projekt i samma valv visar att anteckningar hålls åtskilda. Skrivning via otillåten symbolisk länk nekas. |
| **R4 · Beads** | Flytta [beads.js](desktop/lib/beads.js) och [legacy.js](desktop/lib/legacy.js). Behåll `bd` som enda väg till ärenden, en kö per projekt och kontroll av aktuell revision vid flytt. | Import av samma Beans-projekt två gånger ger inga dubletter. Id:n och beroenden bevaras. En inaktuell flytt nekas. Saknat `bd` skapar ingen alternativ lagring. |
| **R5 · Agentkörning** | Utöka piloten med Claude Code och Gemini CLI. Flytta [chat.js](desktop/lib/chat.js) och promptbygget i `main.js`. Testa först tolkning och argument, sedan start, strömning, återupptagning och stopp med lokala testprogram. | En körning per chatt. `start` följs av relevanta `delta`, `message` eller `error` och ett enda `done`. Användartext går via stdin. Stopp och avslut lämnar inga agentprocesser. En raderad chatt återuppstår aldrig. |
| **R6 · Tavla och godkännande** | Koppla [board.js](desktop/lib/board.js) till den nya körningen. Kontrollera aktuellt projekt, läge, kolumn och blockerande ärenden igen när Build ska starta. | `[[triage-ready]]` signalerar beredskap. I 0.5.0 kräver automatisk start `@build` på sista raden i användarens aktuella meddelande eller sparat Triage-steg. Annars krävs godkännande. I Factory gäller dessutom kontraktet och körlägets spärrar. Planläge blockerar Build. Dubbelklick ger högst en start. |
| **R7 · Byte till Tauri** | Slutför menyer, dialoger, kortkommandon, länkar, fönsterdragning och spärr mot flera instanser. Prova paketerade byggen för macOS, Windows och Linux enligt [dagens mål](desktop/package.json). | Alla 33 metoder och båda prenumerationerna fungerar. Testa även start utanför terminalen, urklipp, länkar och att stänga appen under körning. Återgång är provad på varje plattform som släpps. |

**Öppning utan sidoeffekter.** Sätt `lastProject: null` i R1. I [app.js](desktop/renderer/app.js) sparar `openProject()` inställningar och kan via `loadBeads()` och `loadIntegrations()` starta `bd` och `rtk`. Även `listChats` uppdaterar öppningstiden. Skilj lokal visning från kommandon. Prova projektöppning med initialiserade Beads och aktiv Memory-flik och låt testprogram registrera varje processstart. Förväntat antal projektkommandon är noll.

## Så verifierar vi en migreringsuppgift

**Triage → kontrakt → Plan → Build → Blast radius → Verify → eventuell Review → Ready.** Använd samma checklista manuellt tills Rust-motorn kan genomföra den. Behåll befintliga Board-kolumner och visa stationerna på kortet. Riskbedömning och Verify kräver ingen modellsession.

1. **Före Build** knyt uppgiften till godkänd kontraktsversion, tillåtna och skyddade sökvägar, budget och verifierbart underlag per slutkrav. Begränsa verktyg och skrivytor per station. Stoppa obevakad Build om miljön saknar nödvändigt skydd. Review får lämna utlåtande men saknar skrivrätt till kod.
2. **Inventera ändringar** från en gemensam baslinje med en skrivande körning per arbetskopia. Här saknas Git, så använd relativa sökvägar och innehållshashar. Följ inga länkar ut ur projektet. Med Git ingår även nya, borttagna, indexerade och oindexerade filer. Bedöm båda sökvägarna vid flytt. Jämför på nytt efter varje försök, även efter fel, stopp eller krasch. I [chat.js](desktop/lib/chat.js) räcker därför inte dagens `onSuccess`.
3. **Välj kontroller** enligt [Factory-reglerna](FACTORY.md#första-riskreglerna-för-desktopappen). Högsta risk vinner. Kombinera alla berörda linjers krav och kör identiska kontroller en gång per miljö. Använd separata testdata för Electron och Tauri. Kör aldrig samma verkliga agentjobb två gånger.
4. **Spara bevis** per slutkrav med aktuell fil- och regelversion, godkänt kommando, arbetskatalog, starttid, körlängd, exitkod och sammanfattning. Skilj saknat verktyg, timeout och avbrott från kodfel. De blockerar Ready tills giltigt resultat finns.
5. **Precis före Ready** kontrollera att kontrakt, filer, regler, kommandon, tester och beslut fortfarande gäller samma ändring. Ogiltigförklara berört underlag vid ändring och kör om kontrollerna. High kräver alltid att en människa godkänner den verifierade versionen i alla tre lägen.

### Föreslagna riskregler för migreringen

Sökvägar utgår från `desktop/`. När `AgentIde/` öppnas används prefixet `desktop/` för appfilerna. Projektets `.agentide/` ligger i den öppnade roten. Rust-reglerna nedan är förslag. Oklassificerade filer förblir High tills reglerna godkänts lokalt.

| Risk | Exempel | Obligatorisk kontroll under migreringen |
|---|---|---|
| Low | Endast `renderer/style.css` | `npm test`. Visa om visuell kontroll saknas. |
| Medium | `renderer/board.js`, `lib/chat.js` eller uttryckligen klassad Rust-kod för strömtolkning | Grundtest och `npm run smoke`. För berörd Rust-kod tillkommer Rust-kontroller och motsvarande användarflöde i Tauri. |
| High | `main.js`, `preload.js`, Tauri-kommandon, lagringsformat, behörigheter, riskmotor, byggskript, testkommandon eller fabriksregler | Samtliga tillämpliga kontroller ovan och mänskligt beslut. Granska ändrade kommandon innan de får köras. |
| High vid osäkerhet | Okänd fil, misslyckad inventering eller osäkert underlag | Stoppa automatisk Ready. Red ut orsaken och gör om bedömningen. |

Kör npm-kommandon i `desktop/`. Kör `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings` och `cargo test` i `desktop/src-tauri/` vid Rust-ändringar. [smoke.js](desktop/smoke.js) styr Electron via `webContents`. Verifiera Tauri separat. Innan Electron tas bort ska motsvarande kontroller finnas i den godkända Tauri-linjen.

**Cargo i Verify.** JavaScript-versionen av `validateConfig` och `runChecks` stöder bara npm. Föreslå därför ett fast npm-skript per Rust-kontroll i `desktop/package.json` och koppla dem till Rust-linjen efter lokal granskning. Prova i den isolerade testkopian att verktyg och beroenden finns, att varje exitkod bevaras och att ett medvetet fel blockerar Ready. Vid byte till direkt Cargo-körning i Rust krävs ny granskning av kommandon, arbetskatalog och byggfiler.

### Vem får sätta Ready?

I 0.5.0 ber [Build-prompten](desktop/lib/store.js) agenten att stänga ärendet och [Beads](desktop/lib/beads.js) tolkar normalt `closed` som Ready. När Factory styr uppgiften ska Build i stället begära Verify. Låt Rust-motorn fatta samma beslut för [drag och släpp](desktop/renderer/board.js), [statusmenyn](desktop/renderer/app.js), IPC och inlästa ändringar från `bd`. Visa avvikelse om ett externt stängt ärende saknar underlag. Varken `@build`, en grön testsvit utan täckning av slutkravet eller en AI-granskning räcker som godkännande av High.

**Pilotens stoppregler.** Pausa vid skyddad fil, överskriden budget eller samma fel två gånger i följd utan framsteg. Blockera efter tre misslyckade reparationer totalt. Föreslagen uppgiftsbudget är 30 minuter och 60 000 token över alla sessioner. Vid rättningsbart fel med budget kvar får Build testnamn, kommando, rensat felutdrag och berörda filer. Räkna om risk och verifiera efter varje rättning. Automatisk merge är avstängd.

## Skydda användardata och prova återgång

1. **Före första skrivning** stäng Electron och identifiera den faktiska profilen, inklusive eventuell `AGENTIDE_USER_DATA`. Ta en verifierad säkerhetskopia. Testa på en kopia med ompekade projektsökvägar och valv. En profilkopia kan fortfarande peka på riktiga projekt, instruktioner, hooks och Obsidian-filer.
2. **Behåll format och nycklar.** Bevara `ide.json`, `chats/<sha1(projektsökväg)>/<id>.json`, `steps/<sha1(projektsökväg)>.json`, `skills/` och minnesmappens namn. Testa åäö, mellanslag, äldre `beanId`, egna steg, okända fält, `sessionId` och `contextHash`. Vid ändrade testsökvägar behöver även motsvarande nycklar ändras i kopian. Skriv via temporär fil och atomiskt byte. Stoppa skrivning om befintlig JSON är oläsbar.
3. **Vid byte** låt bara en app åt gången använda den aktiva profilen. Verifiera även gränssnittsvalen i `localStorage['agentide.ui']` separat. De ligger utanför profilens JSON. Dokumentera om paneler och flikval återställs.
4. **Vid fel** stoppa Rust, pausa Factory-kön och säkra senaste data. Bevara körningslogg, överlämningar och godkännanden separat. Electron 0.5.0 kan inte upprätthålla Factory-reglerna. Återuppta ingen Factory-körning i Electron. Vid återgång till Rust ska filerna inventeras och resultaten prövas igen. Öppna den aktuella kompatibla profilen i Electron så att nya chattar följer med. Vid skadad profil, återställ kopian separat och jämför senare ändringar innan något ersätts. En profilåterställning återställer inte externa projektfiler eller Beads-ändringar.

Stoppa leverans vid dataförlust, felaktig behörighet, dubbel Build, kvarvarande process eller oförklarad skillnad i kontraktet.

**Baslinje för 0.5.0** · Alla 38 tester i den tidigare körningen av `npm test` gick igenom. De 33 metodnamnen överensstämmer mellan preload och huvudprocess. Cargo och rustc hittades inte i PATH. UI-testet, Rust-bygget och Factory-fallen återstår.
