import { createRouter, type RouterHistory } from 'vue-router'
import { scrollBehavior } from './scroll'
import CollectionsView from './views/CollectionsView.vue'
import CollectionView from './views/CollectionView.vue'
import HomeView from './views/HomeView.vue'
import IngredientsView from './views/IngredientsView.vue'
import IngredientView from './views/IngredientView.vue'
import PlansView from './views/PlansView.vue'
import PlanView from './views/PlanView.vue'
import RecipeEditView from './views/RecipeEditView.vue'
import RecipeView from './views/RecipeView.vue'
import RecipesView from './views/RecipesView.vue'
import ShoppingView from './views/ShoppingView.vue'
import WeekView from './views/WeekView.vue'

export const createAppRouter = (history: RouterHistory) => createRouter({
  history,
  scrollBehavior,
  routes: [
    { path: '/', redirect: '/week' },
    { path: '/week', component: WeekView },
    { path: '/collections', component: CollectionsView },
    { path: '/collections/:id', component: CollectionView, props: true },
    { path: '/plans', component: PlansView },
    { path: '/plans/:id', component: PlanView, props: true },
    { path: '/recipes', component: RecipesView },
    { path: '/recipes/new', component: RecipeEditView },
    { path: '/recipes/ingredients', component: IngredientsView },
    { path: '/recipes/ingredients/:id', component: IngredientView, props: true },
    { path: '/recipes/:id', component: RecipeView, props: true },
    { path: '/recipes/:id/edit', component: RecipeEditView, props: true },
    { path: '/shopping', component: ShoppingView },
    { path: '/home', component: HomeView },
    { path: '/:rest(.*)*', redirect: '/week' },
  ],
})
