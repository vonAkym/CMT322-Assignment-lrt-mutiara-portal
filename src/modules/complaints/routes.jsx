// Module 3: complaints and ticket tracking. The pages of this module and their addresses.
import ReportPage from './ReportPage.jsx';
import TrackPage from './TrackPage.jsx';
import MyComplaintsPage from './MyComplaintsPage.jsx';
import MyComplaintPage from './MyComplaintPage.jsx';

export default [
  { path: '/report', element: <ReportPage /> },
  { path: '/track', element: <TrackPage /> },
  { path: '/my-complaints', element: <MyComplaintsPage />, resident: true },
  { path: '/my-complaints/:no', element: <MyComplaintPage />, resident: true },
];
