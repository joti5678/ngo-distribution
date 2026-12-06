import { redirect } from 'next/navigation';

export default function LegacyUsersRedirect() {
  redirect('/admin/user-page-management/users');
}