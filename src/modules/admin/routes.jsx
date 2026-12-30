// Module 4: accounts and the staff dashboard. The pages of this module and their addresses.
import AdminPage from './AdminPage.jsx';
import CheckInPage from './CheckInPage.jsx';
import ConfirmedPage from './ConfirmedPage.jsx';
import LoginPage from './LoginPage.jsx';
import SignUpPage from './SignUpPage.jsx';
import TicketPage from './TicketPage.jsx';
import StaffPage from './StaffPage.jsx';

export default [
  { path: '/login', element: <LoginPage /> },   // staff and residents
  { path: '/signup', element: <SignUpPage /> }, // new resident accounts
  { path: '/confirmed', element: <ConfirmedPage /> }, // opened by the link in the confirmation email
  { path: '/admin', element: <AdminPage />, staff: true },
  { path: '/admin/tickets/:no', element: <TicketPage />, staff: true },
  { path: '/admin/check-in', element: <CheckInPage />, staff: true }, // scan a ticket's QR code
  { path: '/admin/staff', element: <StaffPage />, staff: true }, // admins only (the page checks)
];
