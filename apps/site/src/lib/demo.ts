// The folder the screenshots open, in each language: the same files the landing page shows as raw text beside
// the rendered note, so the two always match. `apps/web/tests/screenshots/` writes them into a folder for the
// app, and `pnpm --filter=@vista/web screenshots` retakes the shots after a change here or in the app.
// The notes have no frontmatter until gustavohrm/vista#103 is fixed: rich text shows it as text.
import type { SiteLocale } from "../i18n/locales";

export interface DemoFolder {
  /** The folder's name, shown at the top of the explorer. */
  name: string;
  /** Each file's path inside the folder and its text. */
  files: Readonly<Record<string, string>>;
  /** The note the hero and the views section open. */
  note: string;
  /** The CSV file the table shot opens. */
  table: string;
  /** The word the search shot looks for. */
  query: string;
}

const en: DemoFolder = {
  name: "notes",
  note: "trips/lisbon.md",
  table: "reading-list.csv",
  query: "tram",
  files: {
    "trips/lisbon.md": `# Lisbon in April

Four days, mostly on foot. Book the **tram 28** early in the morning, before the queues.

## Before leaving

- [x] Book the flat in Alfama
- [x] Renew the passport
- [ ] Buy a 24-hour transport card
- [ ] Download offline maps

## Days

| Day      | Morning           | Afternoon             |
| -------- | ----------------- | --------------------- |
| Thursday | Arrive, Alfama    | Miradouro da Graça    |
| Friday   | Tram 28 to Estrela | LX Factory           |
| Saturday | Belém             | Pastéis and the river |
| Sunday   | Feira da Ladra    | Fly home              |

> Ask Rita which bakery she meant near the tram stop.
`,
    "trips/porto.md": `# Porto, maybe in autumn

- Take the train from Lisbon, about three hours.
- Walk the Ribeira at sunset.
- The tram along the river runs to Foz.
`,
    "reading-list.csv": `Title,Author,Year,Status,Rating
The Book of Disquiet,Fernando Pessoa,1982,Reading,
Blindness,José Saramago,1995,Finished,5
Journey to Portugal,José Saramago,1981,To read,
The Elephant's Journey,José Saramago,2008,Finished,4
Lisbon: What the Tourist Should See,Fernando Pessoa,1992,To read,
Night Train to Lisbon,Pascal Mercier,2004,Finished,4
`,
    "work/weekly-review.md": `# Weekly review

## Done

- Shipped the new onboarding emails
- Took the tram to the client's office for the kickoff

## Next week

- [ ] Draft the Q3 plan
- [ ] Review the budget with Ana
`,
    "work/ideas.md": `# Ideas

- A shared reading list for the team
- Monthly walking meeting, maybe by tram to the river
`,
    "journal/2026-04-02.md": `# 2 April

Rain all morning. Finally finished *Blindness*. Planned the Lisbon days over coffee.
`,
  },
};

const ptBR: DemoFolder = {
  name: "notas",
  note: "viagens/lisboa.md",
  table: "leituras.csv",
  query: "bonde",
  files: {
    "viagens/lisboa.md": `# Lisboa em abril

Quatro dias, quase tudo a pé. Pegar o **bonde 28** cedo, antes das filas.

## Antes de viajar

- [x] Reservar o apartamento em Alfama
- [x] Renovar o passaporte
- [ ] Comprar o passe de transporte de 24 horas
- [ ] Baixar os mapas offline

## Dias

| Dia     | Manhã               | Tarde                 |
| ------- | ------------------- | --------------------- |
| Quinta  | Chegada, Alfama     | Miradouro da Graça    |
| Sexta   | Bonde 28 até Estrela | LX Factory           |
| Sábado  | Belém               | Pastéis e o rio       |
| Domingo | Feira da Ladra      | Voo de volta          |

> Perguntar à Rita qual padaria ela indicou perto do ponto do bonde.
`,
    "viagens/porto.md": `# Porto, talvez no outono

- Ir de trem desde Lisboa, cerca de três horas.
- Caminhar pela Ribeira ao pôr do sol.
- O bonde pela beira do rio vai até a Foz.
`,
    "leituras.csv": `Título,Autor,Ano,Situação,Nota
Livro do Desassossego,Fernando Pessoa,1982,Lendo,
Ensaio sobre a Cegueira,José Saramago,1995,Lido,5
Viagem a Portugal,José Saramago,1981,Quero ler,
A Viagem do Elefante,José Saramago,2008,Lido,4
Lisboa: O Que o Turista Deve Ver,Fernando Pessoa,1992,Quero ler,
Trem Noturno para Lisboa,Pascal Mercier,2004,Lido,4
`,
    "trabalho/revisao-semanal.md": `# Revisão semanal

## Feito

- Lançamos os novos e-mails de boas-vindas
- Fui de bonde ao escritório do cliente para o kickoff

## Próxima semana

- [ ] Rascunhar o plano do terceiro trimestre
- [ ] Revisar o orçamento com a Ana
`,
    "trabalho/ideias.md": `# Ideias

- Uma lista de leitura compartilhada para o time
- Reunião mensal caminhando, talvez de bonde até o rio
`,
    "diario/2026-04-02.md": `# 2 de abril

Choveu a manhã toda. Terminei *Ensaio sobre a Cegueira*. Planejei os dias em Lisboa tomando café.
`,
  },
};

const es: DemoFolder = {
  name: "notas",
  note: "viajes/lisboa.md",
  table: "lecturas.csv",
  query: "tranvía",
  files: {
    "viajes/lisboa.md": `# Lisboa en abril

Cuatro días, casi todo a pie. Tomar el **tranvía 28** temprano, antes de las colas.

## Antes de salir

- [x] Reservar el piso en Alfama
- [x] Renovar el pasaporte
- [ ] Comprar el abono de transporte de 24 horas
- [ ] Descargar los mapas sin conexión

## Días

| Día     | Mañana                 | Tarde                 |
| ------- | ---------------------- | --------------------- |
| Jueves  | Llegada, Alfama        | Miradouro da Graça    |
| Viernes | Tranvía 28 a Estrela   | LX Factory            |
| Sábado  | Belém                  | Pastéis y el río      |
| Domingo | Feira da Ladra         | Vuelo de regreso      |

> Preguntar a Rita qué panadería decía, cerca de la parada del tranvía.
`,
    "viajes/oporto.md": `# Oporto, quizá en otoño

- Ir en tren desde Lisboa, unas tres horas.
- Pasear por la Ribeira al atardecer.
- El tranvía junto al río llega hasta Foz.
`,
    "lecturas.csv": `Título,Autor,Año,Estado,Nota
Libro del desasosiego,Fernando Pessoa,1982,Leyendo,
Ensayo sobre la ceguera,José Saramago,1995,Leído,5
Viaje a Portugal,José Saramago,1981,Por leer,
El viaje del elefante,José Saramago,2008,Leído,4
Lisboa: lo que el turista debe ver,Fernando Pessoa,1992,Por leer,
Tren de noche a Lisboa,Pascal Mercier,2004,Leído,4
`,
    "trabajo/revision-semanal.md": `# Revisión semanal

## Hecho

- Lanzamos los nuevos correos de bienvenida
- Fui en tranvía a la oficina del cliente para el arranque

## Próxima semana

- [ ] Redactar el plan del tercer trimestre
- [ ] Revisar el presupuesto con Ana
`,
    "trabajo/ideas.md": `# Ideas

- Una lista de lectura compartida para el equipo
- Reunión mensual caminando, quizá en tranvía hasta el río
`,
    "diario/2026-04-02.md": `# 2 de abril

Llovió toda la mañana. Terminé *Ensayo sobre la ceguera*. Planeé los días en Lisboa con un café.
`,
  },
};

export const DEMO_FOLDERS: Readonly<Record<SiteLocale, DemoFolder>> = { en, "pt-BR": ptBR, es };
