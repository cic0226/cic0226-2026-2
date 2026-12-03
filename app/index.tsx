import { Redirect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';

export default function IndexRedirect() {
  const { user } = useAuth();
  return <Redirect href={user ? '/(app)/(tabs)' : '/(auth)/login'} />;
}
