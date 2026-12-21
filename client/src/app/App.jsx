import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DemoProvider } from './DemoContext.jsx';
import { Layout } from './Layout.jsx';
import { StudentHome } from '../features/student/StudentHome.jsx';
import { StudentReview } from '../features/student/StudentReview.jsx';
import { StudentOrder } from '../features/student/StudentOrder.jsx';
import { KitchenPage } from '../features/kitchen/KitchenPage.jsx';
import { PickupPage } from '../features/pickup/PickupPage.jsx';
import { OperatorPage } from '../features/ops/OperatorPage.jsx';

export function App() {
  return (
    <DemoProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Navigate to="/operator" replace />} />
            <Route path="/student" element={<StudentHome />} />
            <Route path="/student/review" element={<StudentReview />} />
            <Route path="/student/order" element={<StudentOrder />} />
            <Route path="/kitchen" element={<KitchenPage />} />
            <Route path="/pickup" element={<PickupPage />} />
            <Route path="/operator" element={<OperatorPage />} />
            <Route path="*" element={<Navigate to="/operator" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </DemoProvider>
  );
}