# Meal Planner

A phone-first web app for planning the week's meals and shopping from one list. It installs to the home screen, works offline and has no backend: all data stays in the browser, unless people export it.

## What it does

- **Week**: the meals of a week, by day. Each is a recipe or plain text. A week can be saved as a plan, and filled from one.
- **Recipes**: all recipes, with a search and filters, and under ⋮ the collections, the ingredients, import and export.
- **Shopping**: a list for each week, worked out from its meals, plus items added by hand.
- **Home**: the food at home, which recipes can be chosen by.

## Run it

Needs Node.js 22.12 or newer.

```sh
npm ci
npm run dev       # local development
npm test          # tests
npm run lint      # ESLint, also for which folder may use which
npm run build     # type check and production build
npm run preview   # serve the production build, including the service worker
npm run icons     # regenerate app icons from public/icon.svg
```

## How it is put together

[CLAUDE.md](CLAUDE.md) has the decisions behind the app and how to work on it.

- **`src/domain`**: the types and the rules, such as how a line is read, what a week needs and what an import would write. No Vue and no database, so all of it can be tested by calling it.
- **`src/data`**: what is stored, in IndexedDB through Dexie, and the functions that read and change it. For any schema change, add a new `version()` in `src/data/db.ts` instead of editing an old one.
- **`src/drive`**: the backup in Google Drive.
- **`src/ui`**: the pages, with Vue 3 and Vue Router. They use the functions of `src/data`, never its tables. URLs use a hash because GitHub Pages cannot rewrite deep links.

`npm run lint` checks these borders. Types of what is stored or imported come from the schemas that check it (Valibot), next to each other in `src/domain`. `UserError` is for failures that people can do something about: its message is shown as it is. Pages run everything that can fail with `useAction` or `act`, so a failure always shows.

- **Offline and install:** `vite-plugin-pwa`, configured in `vite.config.ts`.

## Recipes and plans

Recipes, their pictures and plans are personal data, so they are kept out of git. **Import files**, under ⋮ on the Recipes and Collections pages, loads them from JSON files, one or several at once. Library files for development go in `data/`, which git ignores.

Exports are JSON files in the same format, with everything they need inside. They are under ⋮ too:

- **Export** on a recipe's page: the recipe, its picture and the ingredients it uses (`recipe-bean-chili.json`).
- **Export** on a plan's page: the plan and every recipe it needs (`plan-quick-week.json`).
- **Export** on a collection's page: its plans and recipes, and the recipes from other collections that its plans need (`collection-my-book.json`).
- **Export everything** next to **Import files**: all recipes, pictures, plans, collections and ingredients, all weeks and shopping lists, and the food at home (`meal-planner-2026-12-30.json`).

Only **Export everything** has weeks, shopping lists and the food at home, in four optional parts:

- `weeks`: each week by its Monday (`start`), also past ones, with its `meals` and its `purchases`: what was bought or taken off the list. `ownAmounts`, which can be left out, has the amounts that people changed for that week. The rest of a list is worked out from the meals.
- `typedItems`: shopping items that people added by hand, with an `ingredientId` and an `amount` where they have those. Older files have only their `text`.
- `choices`: whether an item without an ingredient is a staple, and its section.
- `home`: the food at home, each with an `ingredientId`, its `amounts` (empty when nobody said how much), the day it was `added` and, if someone set one, the day it `expires`.

Importing an export straight back changes nothing. A plan's meal whose recipe was deleted is left out.

The format, here with a single plan and its recipe:

```json
{
  "format": "meal-planner-library",
  "version": 3,
  "ingredients": [
    { "id": "black-beans", "name": "Black beans", "aliases": [], "section": "dry", "isStaple": false },
    { "id": "yellow-onion", "name": "Yellow onion", "aliases": ["onion"], "section": "produce", "isStaple": false }
  ],
  "recipes": [
    {
      "id": "bean-chili",
      "collectionId": "my-book",
      "name": "Bean Chili",
      "servings": 4,
      "tags": ["Main", "No Meat"],
      "ingredients": [
        {
          "text": "2 (15-ounce) cans black beans, rinsed",
          "ingredientId": "black-beans",
          "amount": { "quantity": 30, "unit": "ounce" },
          "equivalent": { "quantity": 2, "unit": "15-ounce can" },
          "preparation": "rinsed",
          "substitutions": [{ "text": "pinto beans" }]
        },
        { "text": "1 onion, cut in rings", "ingredientId": "yellow-onion", "amount": { "quantity": 1 }, "preparation": "cut in rings", "substitutions": [] }
      ],
      "steps": ["Cook the onion.", "Add the beans and simmer for 20 minutes."],
      "link": "",
      "notes": "",
      "nutrition": { "calories": 111, "totalFat": 2.2, "sodium": 0 }
    }
  ],
  "images": {},
  "collections": [{ "id": "my-book", "name": "My Book" }],
  "plans": [
    {
      "id": "quick-week",
      "collectionId": "my-book",
      "name": "Quick Week",
      "overview": "Little cooking.",
      "meals": [
        { "day": 0, "slot": "dinner", "kind": "recipe", "recipeId": "bean-chili", "name": "Bean Chili", "servings": 2 },
        { "day": 1, "slot": "lunch", "kind": "text", "title": "Leftovers" },
        { "day": 1, "slot": "other", "kind": "text", "title": "Fruit salad" }
      ]
    }
  ]
}
```

Day 0 is Monday. A day has one meal in `breakfast`, `lunch` and `dinner`, and any number in `other`. A meal of a recipe also has the recipe's name, for when the recipe is deleted. Without `servings` it is made for as many as the recipe is. An ingredient's `shop` says what its preparation means for the shopping list, such as `{ "part": "zest" }`. The app works it out when it reads a line. `nutrition` can be left out, and so can each value in it: `calories` (kcal), `totalFat`, `saturatedFat`, `totalCarbs`, `fiber`, `sugars`, `protein` (g), `cholesterol` and `sodium` (mg), all per serving. `images` holds pictures as `data:image/` URLs by recipe id. `LibrarySchema` in `src/domain/libraryFile.ts` describes the whole format.

Files of version 2 can still be imported (`src/domain/version2.ts`). That is for the switch to version 3 and will go. The same is true of `src/data/oldData.ts` and `LayoutNotice.vue`, which tell people with data in the old layout to import their export.

An import finds ingredients by id, name and other names. Yours keep their own name, section and staple choice, and only new ones are added.

What an import does when a name is already in use, ignoring case and extra spaces:

- **A plan with the same name in the same collection** is overwritten after a warning. So is one with the same id and at least half of the same recipes, wherever it is: it moves to the file's collection and gets the file's name. Its recipes with the same id are updated and moved too, and so are others that only it uses. They keep their ids, so weeks and other plans still show them. Recipes that it no longer uses stay.
- **A recipe with the same name from elsewhere** is shared when it is identical. Otherwise the new one is added as "Recipe name (Plan name)".
- **A recipe that no plan in the file uses**, such as one from its own export, is added when it is new. One with the id or else the name of a stored recipe is a new version of it, and replaces it after a warning. The stored recipe keeps its id, so weeks and plans still show it.

There is one warning about recipes and plans for each file. **Overwrite** replaces what it lists, **Keep mine**, where that is possible, adds only what is new, and **Cancel** imports nothing.

Weeks and shopping lists come after that, and then the food at home, each with a question of their own, so people can take new recipes and still keep their week. A file without these parts leaves them alone.

- **A week that has nothing here** is added.
- **A week with other meals or ticks** is replaced after a warning that names it, meals and ticks together. **Keep mine** leaves both as they are.
- **Items added by hand** are added when they are not on the list yet. Those that are keep their own tick.
- **Staple and section choices** are added where there is none yet.
- **Food at home** is added when there is none of that ingredient here. When there is, with another amount or date, a question names it: **Replace** or **Keep mine**. What is only here stays (`src/domain/homeImport.ts`).

Meals and items follow their recipes and ingredients when those have another id or name here (`src/domain/weekImport.ts`). When a week needs a recipe that is not here because its plan was left out, the recipe is added too. An import is all or nothing.

The bookmark on the Week page saves the week on screen in "Saved", with its typed meals and servings. **Plans** on the Week page shows the collections with their plans, to use one for that week, and a dice that uses a random one. Using a plan replaces the breakfasts, lunches and dinners that it has too, after a warning. Its other meals are added to those of the day, except ones that are already there.

### Collections

A collection holds recipes and plans, such as those from one book. Every recipe and every plan is in one collection, and a plan can use recipes from any of them. "Saved" is always there. Others can be made, renamed and, once empty, deleted. A plan's page renames, moves and deletes the plan, and editing a recipe moves the recipe. An import finds collections by id, then by name, and adds the rest.

## Google Drive

**Google Drive**, next to **Import files**, keeps everything that **Export everything** has in one file, `meal-planner-library.json`, in a folder "Meal Planner" in people's own Drive. An export updates that file, and Drive keeps older versions for a while, typically 30 days. An import works like that of any other file. The browser talks to Google directly, in `src/drive`, and the app may only see files that it made (scope `drive.file`).

An export asks first when the file is not the one that this browser last exported or imported, or when there is nothing in this browser. The app finds the file by its id, or else by a private mark, so it can be renamed or moved. The access lasts about an hour and is only kept in memory. **Disconnect** takes it away.

To set it up, in the [Google Cloud console](https://console.cloud.google.com/):

1. Create a project and turn on the **Google Drive API** in it.
2. In **Google Auth Platform**, fill in the app's name and your email address. For **Audience**, choose **Personal** if it is offered and only you will use the app: this can't be changed later. Otherwise choose **External**. While that is in testing, add yourself as a test user and expect to give access again every 7 days, or publish the app.
3. Under **Clients**, create a client of the type **Web application**. Add each address of the app under **Authorized JavaScript origins**, such as `http://localhost:5173`. Other addresses need https. Redirect URIs stay empty.
4. Copy `.env.example` to `.env.local`, put the client ID in it, and restart `npm run dev`. The ID is not a secret. The app needs no client secret.

The published app takes the ID from `.env.production`, which is in git: the ID is in the built app anyway. Its origin, such as `https://<user>.github.io` without a path, has to be on the client's list too. A build without an ID has no Google Drive button.

## Tags

A recipe's tags are free text, such as "Main", "Chicken" or "No Meat". Every word gets a capital, and other letters stay as typed. Tags that differ only in case are the same, and the spelling in use wins (`src/domain/tags.ts`). People add them when they edit a recipe, or they come with an import. Nothing else adds or changes them. The search on the Recipes page and the one for a meal show recipes that have all of the chosen tags. They can also filter by collection and by [what is at home](#food-at-home).

## Ingredients

In `src/domain`, `scaleLine.ts` writes a line for other servings, with the units of the shopping list. `parseLine.ts` reads a typed line into an ingredient's name, an amount, the same amount in another way, and the preparation. `shop.ts` reads what the preparation means in the shop. `units.ts` has the one table of units. `ingredientIndex.ts` finds the name in the ingredient list, also by its other names. A line that fits nothing is marked, and people correct its text or add the ingredient (`IngredientRows.vue` and `IngredientEditor.vue` in `src/ui/components`). An ingredient's page, from **Ingredients** under ⋮ on the Recipes page, renames, merges and deletes it, and holds its store section and whether it is a staple.

## Shopping list

The list adds up what each week's recipes need, scaled to each meal's servings, and is worked out each time it is shown (`src/domain/shoppingList.ts`). Only decisions are stored: a purchase says how much of an item was bought in a week, or that it was taken off. An item is ticked while its purchase covers what is needed now, so it opens again when more is needed, and undoing that change brings the tick back. Each week has its own list, and past weeks are not shown. `needs.ts` says what each recipe needs of an ingredient, and `totals.ts` which units add up. A line without an ingredient is listed as typed. An amount that people change in an opened item replaces the planned one (`ownAmounts`) until the week's meals need something else (`changePlanned` in `src/data/weeks.ts`).

Items are grouped by store section, in the order of `SECTIONS` in `src/domain/sections.ts`. The first rule there that fits a new ingredient's name decides, and "Store section" in an opened item overrules it from then on. Items added by hand join the first week on the list.

A ticked item moves to "In the cart", folded away below its list. The home icon there takes everything in it off the list and puts it in Home, with today's date and the amounts shown (`moveToHome` in `src/data/home.ts`). A small home icon in a row says that some of it is at home already.

Pressing an item opens its amount and unit, whether it is a staple, and the trash. Below are the recipes that use it, their substitutions, the same amount in another way when every recipe gives one, and the amount in metric or US units. Only the checkbox ticks the item. These come from the recipes and meals as they are now.

## Food at home

**Home** has one entry for each ingredient. Buying or adding it again replaces the entry, and nothing is ever taken off or subtracted by itself. Each store section starts with what to use first: by expiration date, or without one by the usual number of days below.

The home icon in front of the recipe filters finds recipes that use what is there (`src/domain/home.ts`). It counts different ingredients without staples and water, and a listed substitution counts for the ingredient that it replaces. The order is:

1. The most matching ingredients.
2. The highest score, the average over those ingredients of `0.6 x age + 0.4 x nearness`. `age` is the days since it was added and `nearness` is 30 minus the days until it expires. Both are kept between 0 and 30 and divided by 30.
3. The name.

Without an expiration date, a usual number of days for its store section counts from the day it was added: seafood 2, meat 3, prepared food 4, bread 5, produce 7, deli and dairy 14, other 30, frozen 90 and dry goods 365.

## The app as a page in Claude

`page/` and `vite.page.config.ts` build the same app as a private page for the Claude app. They are on hold: they were made for the layout before version 3, do not build now, and are left out of the type check, the linter and the tests.

## Deploy to GitHub Pages

1. Create an empty GitHub repository. It must be public on a free GitHub plan.
2. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Push `main`. Every push checks, builds and publishes the app at `https://<user>.github.io/<repository>/`.
4. Add `https://<user>.github.io` to the Google client, as above.

Nothing built goes in git. Data belongs to the address, so the published app starts empty, also on a computer that has data at `localhost`: import an export there. An installed app looks for a new version when it opens or comes back to the front, and then asks before it switches.

The workflow takes the site's path from the repository name. For a custom domain or a `<user>.github.io` repository, set `BASE_PATH` to `/` in `.github/workflows/deploy.yml`.
