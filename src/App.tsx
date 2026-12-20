import { NavLink, Route, Routes } from 'react-router-dom';
import { IconBook, IconCalendar, IconCart, IconFridge, IconMore } from './components/icons';
import { AiSuggest } from './pages/AiSuggest';
import { FindRecipe } from './pages/FindRecipe';
import { ImportRecipe } from './pages/ImportRecipe';
import { Fridge } from './pages/Fridge';
import { Interview } from './pages/Interview';
import { Planner } from './pages/Planner';
import { More } from './pages/More';
import { RecipeDetail } from './pages/RecipeDetail';
import { RecipeEditor } from './pages/RecipeEditor';
import { Recipes } from './pages/Recipes';
import { Shopping } from './pages/Shopping';
import { useData } from './store/DataContext';

export function App() {
  const { shopping } = useData();
  const toBuy = shopping.filter((s) => !s.checked).length;
  return (
    <>
      <main className="app">
        <Routes>
          <Route path="/" element={<Fridge />} />
          <Route path="/przepisy" element={<Recipes />} />
          <Route path="/przepisy/nowy" element={<RecipeEditor />} />
          <Route path="/przepisy/ai" element={<AiSuggest />} />
          <Route path="/przepisy/import" element={<ImportRecipe />} />
          <Route path="/przepisy/znajdz" element={<FindRecipe />} />
          <Route path="/przepisy/:id" element={<RecipeDetail />} />
          <Route path="/przepisy/:id/edytuj" element={<RecipeEditor />} />
          <Route path="/plan" element={<Planner />} />
          <Route path="/zakupy" element={<Shopping />} />
          <Route path="/ustawienia" element={<More />} />
          <Route path="/wywiad" element={<Interview />} />
        </Routes>
      </main>
      <nav className="nav" aria-label="Główna nawigacja">
        <div className="nav-inner">
          <NavLink to="/" end>
            <IconFridge />
            Lodówka
          </NavLink>
          <NavLink to="/przepisy">
            <IconBook />
            Przepisy
          </NavLink>
          <NavLink to="/plan">
            <IconCalendar />
            Plan
          </NavLink>
          <NavLink to="/zakupy">
            <span style={{ position: 'relative', display: 'inline-flex' }}>
              <IconCart />
              {toBuy > 0 && <span className="badge">{toBuy}</span>}
            </span>
            Zakupy
          </NavLink>
          <NavLink to="/ustawienia">
            <IconMore />
            Ustawienia
          </NavLink>
        </div>
      </nav>
    </>
  );
}
