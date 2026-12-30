// Module 4: accounts and the staff dashboard. The pages of this module and their addresses.
import AdminPage from './AdminPage.jsx';
import CheckInPage from './CheckInPage.jsx';
import ConfirmedPage from './ConfirmedPage.jsx';
import ForgotPage from './ForgotPage.jsx';
import LoginPage from './LoginPage.jsx';
import NewPasswordPage from './NewPasswordPage.jsx';
import SignUpPage from './SignUpPage.jsx';
import TicketPage from './TicketPage.jsx';
import StaffPage from './StaffPage.jsx';

export default [
  { path: '/login', element: <LoginPage /> },   // staff and residents
  { path: '/signup', element: <SignUpPage /> }, // new resident accounts
  { path: '/confirmed', element: <ConfirmedPage /> }, // opened by the link in the confirmation email
  { path: '/forgot', element: <ForgotPage /> }, // asks for a link to choose a new password
  { path: '/new-password', element: <NewPasswordPage /> }, // opened by that link
  { path: '/admin', element: <AdminPage />, staff: true },
  { path: '/admin/tickets/:no', element: <TicketPage />, staff: true },
  { path: '/admin/check-in', element: <CheckInPage />, staff: true }, // scan a ticket's QR code
  { path: '/admin/staff', element: <StaffPage />, staff: true }, // admins only (the page checks)
];
