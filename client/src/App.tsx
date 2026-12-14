import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Projects from './pages/Projects';
import ProjectDetail from './pages/ProjectDetail';
import Characters from './pages/Characters';
import Videos from './pages/Videos';
import Settings from './pages/Settings';

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/"                 element={<Dashboard />} />
        <Route path="/projects"         element={<Projects />} />
        <Route path="/projects/new"     element={<ProjectDetail />} />
        <Route path="/projects/:id"     element={<ProjectDetail />} />
        <Route path="/characters"       element={<Characters />} />
        <Route path="/videos"           element={<Videos />} />
        <Route path="/settings"         element={<Settings />} />
        <Route path="*"                 element={<div className="p-8 text-gray-500">Page not found.</div>} />
      </Routes>
    </Layout>
  );
}
