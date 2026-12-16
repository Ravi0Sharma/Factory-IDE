# AgentIde

*Målbild för den färdiga appen · [Hela produktplanen](FACTORY.md)*

AgentIde är ett chattbaserat desktop-IDE för **Claude Code, Codex och Gemini CLI**. Du beskriver en uppgift i chatten och följer den på Board. Varje projektmapp har egna arbetsflöden, **Factory Lines**, som du redigerar i en lista eller som en graf.

## Från idé till Ready

| Steg | Vad händer? |
|---|---|
| **Intake → Triage** | Beads samlar uppgifter och beroenden. Triage klargör målet, vilka filer som får ändras och hur resultatet ska verifieras. |
| **Plan → Build** | Plan delar upp arbetet i delmål. Build genomför ett delmål i taget inom godkända ramar. |
| **Blast Radius → Verify** | Motorn beräknar vilka delar av appen som påverkas och väljer tester. Högsta risknivån gäller vid osäkerhet. |
| **Review → Ready** | En separat agent granskar följdfel vid behov. Ready kräver godkända kontroller och vid hög risk även en människas beslut. |

## Så styr AgentIde arbetet

- **Context Engineering** skyddar kontextfönstret. Context Map hämtar relevanta regler, skills och beslut. Appen förbereder handoff vid 40 % och byter session vid 50 %, tidigare om nästa steg kräver det. Vid rollbyte får en ny session mål, framsteg, testresultat och nästa steg.
- **Harness Engineering** styr verktyg, skrivbehörigheter och budgetar. Upprepade fel utan framsteg pausar arbetet. Förbrukad tid och antal försök följer med vid handoff.
- **Graph Engineering** kopplar ihop stationerna. Graphify visar kodens beroenden. Körningsgrafen avgör om uppgiften går vidare, återgår till Build eller väntar på dig.
- **Context Lake** samlar granskade beslut och lärdomar i Obsidian. **rtk** kortar terminalutdata. **tmux** kan användas separat för långlivade terminalsessioner.

## Skills vid behov

| Område | Skills |
|---|---|
| Kontext och beslut | `principle-guard-the-context-window` begränsar underlaget. `show-me-your-work` dokumenterar viktiga beslut och resultat. |
| Verifiering | `create-verification-skill` skapar kontroller för verkliga användarflöden. `maintain-verification-skill` håller dem aktuella. |
| Kod och granskning | `tdd` är frivillig i Build. `blast-radius` letar följdfel och `interrogate` prövar designbeslut. |
| Förbättring | `reflect` föreslår ändringar, `automate-me` fångar återkommande arbetssätt och `principle-encode-lessons-in-structure` omsätter lärdomar i tester eller regler. |
| Kodvård och dokumentation | `no-comments` granskar kommentarer på begäran. `unslop`, Humanizer och avoid-ai-writing språkgranskar text. Diagram Design visualiserar arkitekturen. |

**SkillSpector** granskar importerade skills före aktivering. Med **evals** jämför du samma uppgift med och utan en skill innan den blir standard.

## Tre körlägen

- **Assisted** – du godkänner varje stationsbyte.
- **Factory** (standard) – du startar en uppgift. Appen fortsätter tills den är klar eller behöver ditt beslut.
- **Autonomous** – appen hämtar godkända uppgifter ur kön inom samma behörigheter och riskkrav.
