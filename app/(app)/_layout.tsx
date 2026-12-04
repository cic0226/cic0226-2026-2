import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { FavoritesProvider } from '@/context/FavoritesContext';
import { notificationService } from '@/services/notifications/notificationService';

export default function AppLayout() {
  useEffect(() => {
    const unsub = notificationService.configurarListeners();
    return unsub;
  }, []);

  return (
    <FavoritesProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
      </Stack>
    </FavoritesProvider>
  );
}
