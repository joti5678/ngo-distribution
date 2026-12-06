import { redirect } from 'next/navigation';

export default function LegacyAccessRedirect() {
  redirect('/admin/user-page-management/access');
}