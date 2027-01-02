import { router } from 'expo-router';
import { AppAlert } from '../components/ui/popupQueue';
import { authService } from './auth.service';

export async function performLogout() {
  const { error } = await authService.signOut();
  if (error) {
    AppAlert.alert('Could not log out', 'Check your connection and try again.');
    return;
  }
  router.replace('/(auth)/login');
}
