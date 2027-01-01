# Meal Planner

A web app (PWA) for planning the week's meals and shopping for them from one list. This file has the decisions behind it and what is easy to get wrong. [README.md](README.md) explains the file format, how an import decides, Google Drive and deployment. Read the part that you are about to change.

## Goal and limits

- Phone first, and usable on a desktop. Check every page change at 360 x 780, the size of the user's phone, and at 1280 px wide: nothing may run off the screen.
- One user, no accounts, no backend. All data stays in the browser, and leaves it only through an export.
- The app is hosted on GitHub Pages, under `/<repository>/`. `.github/workflows/deploy.yml` publishes every push to `main`, so **don't push unless the user asks**. Then run `git push origin main` and stop: the user wants no checks of privacy or of the live site at that point, and no waiting for the workflow. Other local branches are private, so push only `main`, by name. The repository is public, commit messages and tests too: keep private things out while you write them.
- Recipes, plans and pictures are personal. They never go in git, also not as examples or test data: make something up. `data/` is ignored and holds the user's files. Don't change those that are there.
- `.env.production` holds the Google client ID for the published app. It is in git because it is public there anyway. `.env.local` has it for development and stays out of git. There is no client secret, and none may be added.
- `page/` and `vite.page.config.ts` (the app as a page in Claude) are stopped. Don't build, extend or publish them. They don't work with the present data layout and are left out of all checks. `setAsk` and `src/ui/draft.ts` are only there for them.

## Words

Use these in code, in the app and in commits. A plan is not a "playbook", and a collection is not a "cookbook".

- **Recipe**: stored for a number of servings, and scaled for each meal.
- **Week**: the seven days from a Monday that are being planned and shopped for.
- **Plan**: a saved set of meals to fill a week with.
- **Collection**: holds recipes and plans. Each of those is in exactly one.
- **Home**: the food that the user has at home, one entry for each ingredient. Not "pantry" or "fridge".
- **Saved**: the collection that is always there. It can't be renamed or deleted. New recipes start in it, and weeks saved as a plan always go there.

## Design

The user likes it minimalist: icons rather than words, few taps for what is done often, and the same thing at the same place on every page.

- Every page starts with `TopBar`: the back arrow on the left, then the page's own actions, and ⋮ (`MoreMenu`) on the right for what is needed less often. A pencil means edit. Every sheet closes with ✕. On a recipe's page the name is below the picture.
- These stay words: the four tabs, "Plans", "Use", "Save", and the answers and choices where a mistake costs something: Overwrite, Replace, Keep mine, Merge, Move, Delete.
- An icon without words is an `IconButton`. Its label says what it does and to what, such as "Add lunch on Tuesday". It is about 44 px, and the focus ring and the contrast have to stay visible. A page without a title on screen still has an `h1` with the class `spoken`.
- Icons come from Lucide. Only the ones in use are copied into `src/ui/icons.ts`, named by what they mean here. Breakfast is an egg, lunch a hamburger, dinner a fork and knife, and "other" a plus: the user chose them. The licence is in `public/icon-licenses.txt`, and has to stay.
- Monday to Friday with only a dinner each fit above the tabs in 360 x 740 without scrolling, also when all names take two lines. So there are no lines between the days. The phone is 780 high, but the user wants it to fit in 740. Measure it when you change the Week page.
- The "Plans" page starts with folded collections: the user wants to choose a collection first, and then a plan. Plans show as large cards with their pictures, title and meals, not as a compact list. The user likes seeing them. The dice at the top fills the week from a random plan of any collection, like its "Use" button. It asks with the plan's name, and has no second roll: the user doesn't need one.
- What folds has a `FoldButton` above it.
- A tap on a meal opens its recipe. ⋮ opens what can be changed about the meal, with a small map of the week to move it.
- The dice in the sheet for choosing a meal plans a random recipe out of those that the search and the filters leave. The message about it has a dice too, which swaps that same meal for another one out of the same search (`randomMeal.ts`). Each recipe has the same chance, also when the list is in order of what is at home. It never touches a meal that was removed or changed since, and goes away with the message.
- An icon that is on or off has `aria-pressed` and gets a filled background when it is on, like the infinity sign for a staple, which the user chose. A bookmark only means saving.
- What was just done is said with `say`, for a moment. It isn't a question and needs no tap, but it can offer one action, such as an undo (`sayWithUndo`).

## Decisions about the app

**Weeks and meals**
- A day has at most one breakfast, lunch and dinner, none of them required, and any number of "other" meals: desserts, sides, or something separate for a guest.
- A meal is a recipe or plain text. Moving one has to stay easy, by dragging or with the map in its sheet. Moving to a taken place swaps the two, and "other" makes room.
- A plan can use recipes from any collection. Using a plan asks before it replaces meals, and adds its "other" meals to those of the day.
- Servings on the recipe page only change what is shown, and what "Add to week" there adds. They never change the recipe or a meal that is already planned, wherever the page was opened from. That is the user's choice. A meal's servings are changed in the meal's sheet.
- Deleting a recipe keeps the meals that used it. They show its last name. Deleting a plan keeps its recipes and the weeks filled from it.

**Shopping list**
- It follows the meals by itself and adds up over recipes. Each week has its own list. Past weeks are not shown.
- A row has an arrow, the name, the amount and, on the right, the checkbox. Only the checkbox ticks an item: a tap anywhere else on the row opens it, as on the Home page. That shows, on one line also at 360 px: minus, the amount, plus, the unit, the infinity sign for a staple and the trash. Below are the recipes that use the item, their substitutions and the amount in other units, and at the very bottom the store section, on one line. Amounts that don't add up, such as "2 cups + 1 lb", each have a line, and an emptied one goes.
- A changed amount is a choice for that week (`OwnAmount`) and never changes a recipe or a meal. As soon as the week's meals need something else, all changed amounts of the week go, and the list says what the meals need again. A move within the week, a typed meal or a new note in a recipe changes nothing that is needed, so the amounts stay then.
- The plus beside the progress opens "Add item": search the ingredients, or create one that isn't there. It becomes a real ingredient. Items added by hand join the first week, have a small hand in their row, and stay whatever happens to the plan. One for an ingredient that is also planned stays a row of its own, and a staple added by hand stays in its section, because someone wants to buy it.
- An item with its details open doesn't move. A new section or staple choice shows its place once the row closes.
- A ticked item moves to "In the cart", folded away below its list. It waits a moment first, so that rows don't move under a finger that ticks several (`src/ui/cart.ts`). Each list has its own cart. Its home icon moves everything in it to Home and off the list, with an undo.
- A small home icon in a row says that some of it is at home. It changes no amount and hides nothing: the user decides.
- The progress, such as "7 / 30", counts all items of a list, also those added by hand and staples.
- Staples are listed apart and without an amount, unless someone chose one. By default those are salt, pepper and oil of no particular kind. Olive oil and other named oils are not staples.
- A tick means "I bought this much". It goes when more is needed, and comes back when that change is undone. The same is true of items that were taken off.
- Packages count by their total size: two 15-ounce cans are 30 ounces.
- Water is never listed. A pinch adds nothing to an amount. An item that a recipe only uses a pinch of is listed without an amount.
- The order of the store sections is the user's own (`SECTIONS` in `src/domain/sections.ts`).

**Home**
- One entry for each ingredient: an amount if someone said one, the day it was added, and an expiration date only if someone set it. A row shows one date. Its icon tells which: a calendar for added, an hourglass for expires. Three days before and on the day it has the warning colour, after that the error colour. In a section, what to use first is at the top: by expiration date, or else by the guess from `SHELF_LIFE`. An open row only moves once it closes.
- **Nothing is taken off or subtracted by the app**, not when a meal is cooked and not when a date has passed. The user chose that. The trash removes an entry, with an undo.
- What is bought or added again replaces the entry: the new amount, today, and no expiration date. The sheet says so before, and the message has an undo.
- Staples can be there and move there from the cart, but never count when recipes are looked for.
- The home chip in front of the filters leaves only recipes that use something at home. The order is the user's: first how many different ingredients match, then the score, then the name. The score is the average over the matches of 0.6 x time since it was added + 0.4 x how close it is to expiring, both within 30 days. Without an expiration date, `SHELF_LIFE` in `src/domain/home.ts` says how long a store section keeps. That is only for the order of recipes and of the Home page: never show it as an expiration date.
- A substitution that is at home counts for the ingredient that it replaces, and one thing at home counts once in a recipe. "4 of 7" leaves out staples and water.

**Ingredients and tags**
- In a recipe, an ingredient is typed as one line, such as "2 cups rice, rinsed". It is read when people leave the field or press Enter: the amount before the name, and only without one there, after it ("rice 2 cups"). A number there can also belong to the name ("7-Up", "flour type 55"): see `AT_END` in `parseLine.ts` and its tests.
- A known ingredient becomes a row: the name, the amount, a pencil. An unknown one stays a text field with a red icon, which opens `IngredientEditor`: amount, unit, trash and a filled plus on one line, then the name, preparation and substitutions, and an arrow that moves the row up. Correcting the line to a known ingredient closes it. The pencil opens the same part, with a check mark. Nothing there counts until it is accepted, but saving the recipe takes in open changes to a known ingredient.
- A recipe can't be saved while a new line waits with a red icon. Lines that it already had without an ingredient show the icon, but never stop a save. New ingredients are only stored together with the recipe.
- The recipe page shows the line's text, so `changeLine` in `editLine.ts` changes text and parts together. Accepting or saving without a change keeps a line exactly as it was.
- A misspelled name is corrected in the line. Another word for a known ingredient stays, and becomes another name of it.
- Tags are free text with a capital for every word. Several filters narrow the result.
- The app never adds or changes tags by itself. "Quick" (25 active minutes or less) and "Top Rated" (9 or more) were set once in the user's data and are not rules in the code. "No Meat" is the user's own judgment: don't correct it from the ingredients.
- Nutrition is optional and always per serving, so it doesn't change with the servings, also for recipes that count batches. An unknown value is left out. 0 means none of it. The app never fills in values. The Week page shows the calories of a meal for all its servings together, lists of recipes those of the whole recipe, and a recipe's page those of the servings chosen there. They show nothing for recipes that count batches (`makes`), because the servings of a batch aren't known. Nothing else is added up.

**Import and export**
- JSON files for one recipe, plan or collection, or for everything. Google Drive holds everything in one file, with the pictures.
- Nothing is overwritten without a question that names it. Weeks have a question of their own, and so does the food at home. A different recipe whose name is taken becomes "Recipe name (Plan name)".
- Importing an export straight back changes nothing. An import is all or nothing.

**Changes of the data layout**
- Data in the browser needs no migration: the user imports a file again. Say so before the switch, so that they can export first.
- The present database is `meal-planner-3`. Use a new Dexie `version()` or a new database. Never edit an old version, and never delete old data: `meal-planner` and `meal-planner-2` stay.
- Reading rests while the page is hidden (`useLiveQuery.ts`). The app can be open in a tab and installed at once, with one database. A phone can freeze the hidden one in the middle of a read, which locks those tables: writes in the other one then wait, and so do all reads after them. After 5 seconds without an answer, a message says to close other tabs. It also covers an update of the database that an old tab holds up.
- What reads version 2 files is temporary: `src/domain/version2.ts`, `src/data/oldData.ts` and `LayoutNotice.vue`. Ask the user before you remove it.

## Architecture

| Folder | Holds | May not use |
| --- | --- | --- |
| `src/domain` | Types and rules | Vue, Dexie, the other folders |
| `src/data` | Tables, and the functions that read and change them | Vue, `drive`, `ui` |
| `src/drive` | The backup in Google Drive | Vue, Dexie, `ui` |
| `src/ui` | Pages, components, how things are written on screen | Dexie, `src/data/db.ts` |

ESLint checks this. The one exception is `useLiveQuery.ts`, which uses Dexie to follow a query. Tests may use anything.

Where the truth is:

- **Types** come from the Valibot schemas that also check an import: `v.InferOutput<typeof RecipeSchema>`. Change the schema, not a copy of the type. `LibrarySchema` in `libraryFile.ts` is the whole file format.
- **The shopping list** is not stored. `shoppingList.ts` works it out from meals, recipes and decisions: `Purchase` (bought or taken off), `OwnAmount` (changed by hand), `TypedItem` (added by hand) and `ItemChoice`. Don't store results, or they go out of date.
- **Changes to meals and recipes** go through `changePlanned` in `src/data/weeks.ts`. It compares what the weeks need before and after, in the same transaction, and drops the changed amounts. A write that goes around it leaves wrong amounts on the list.
- **What an import writes** is decided by `planImport`, without a database. `importLibrary` only reads what is stored and writes the outcome, in one transaction.
- **Finding recipes** is `recipeSearch.ts` in `src/ui`, for the recipe list, the sheet for a meal and the dice. What is at home is ranked by `rankByHome` in `src/domain/home.ts`.
- **Units** are one table in `units.ts`. `parseAmount` reads amounts, and `ui/formatAmounts.ts` writes them.
- **Keys of shopping items** are the union `ItemKey`. Only `keyText` turns one into text.

## Choices that look odd

- `TypedItem.text` holds the ingredient's name. Items from before they had an ingredient are only text, such as "2 onions", and `readTyped` reads the amount from it. Library files and browsers still have those.
- A plan's meal can leave out its servings. It then follows the recipe, also after the recipe changes. A week's meal always has them.
- A meal of a recipe also stores the recipe's name. It is only for when the recipe is deleted. Until then the present name is shown.
- `RecipeIngredient.shop` is read from the line and stored, so the list doesn't read text each time. Pass new or changed lines through `withShop`.
- `Amount.unit` is text and not a union, because of units such as "15-ounce can".
- `Substitution.amount` isn't used yet. It belongs to the layout that the user approved, so keep it.
- An answer to an import question lists what people saw. If the data has changed since, the import asks again.
- Dates are local days as `YYYY-MM-DD` text, so no time zone can shift them. Use the functions in `dates.ts`, and `useToday` for a page where today matters: it changes at midnight.
- Pictures have their own table, so that lists of recipes load fast.

## Working on it

PowerShell may refuse `npm` and `npx`, because it blocks scripts. `npm.cmd` and `npx.cmd` work there.

| | PowerShell | Other shells |
| --- | --- | --- |
| Start | `npm.cmd run dev` | `npm run dev` |
| Tests | `npm.cmd test` | `npm test` |
| One file | `npx.cmd vitest run src/domain/units.test.ts` | `npx vitest run …` |
| Linter | `npm.cmd run lint` | `npm run lint` |
| Type check and build | `npm.cmd run build` | `npm run build` |

Tests, linter and build all have to pass before a commit. They don't depend on each other, so run them side by side. Remove `dist` afterwards.

- **Tests** sit next to the code. They run in Node. A test of a component starts with `// @vitest-environment happy-dom`. A test with a database imports `fake-indexeddb/auto` and calls `reset()` from `src/data/testing.ts`, which puts "Saved" back. `src/drive/fakeDrive.ts` stands in for Google. Never use a real account.
- **A change to what a page does** needs a test that goes through the page to the result: press what people press, and read the outcome where they see it. `openApp` in `src/ui/testing.ts` helps, and `WeekView.test.ts` is an example.
- **Failures** always show. `UserError` is for what people can act on, and its message is shown as it is. Run actions with `useAction`, which shows the message in place, or `act`, which shows it over the page.
- **Style**: no semicolons, single quotes, two spaces. Comments are short, in plain English, and give the reason. Text in the app is plain English for people who don't program.
- **Questions** go through `ask()`, which uses the browser's own `confirm`. Automated browsers often answer that with no.

Traps:

- Paths have to work under a sub-path. Use the router, or `import.meta.env.BASE_URL`, and never a link that starts with `/`. Build with `BASE_PATH=/meal-planner/` to try it.
- Saving a file in `src` updates or reloads the page that the user has open on port 5173, and unsaved text there is lost. Do bigger work in a git worktree with its own `npm ci` and another port.
- Browser data belongs to one origin, so another port starts empty. Test there, with made-up data.
- Google sign-in only works on addresses that the client allows. Locally that is `http://localhost:5173`, so keep that port for the app. If it is taken, Vite picks the next one, unless you add `-- --strictPort`.
- `npm install` can rewrite many "dev" labels in `package-lock.json` that have nothing to do with your change. Use `npm ci` unless you add a package, and then commit only what the package needs.
