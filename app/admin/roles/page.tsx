import { redirect } from 'next/navigation';

export default function LegacyRolesRedirect() {
  redirect('/admin/user-page-management/roles');
}