<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { SessionDto, TotpSetupResponse } from '@shop/contracts';
import { useAuthStore } from '../stores/auth.store';
import { useToastStore } from '../stores/toast.store';
import { useI18n } from '../i18n';

const { t, locale } = useI18n();
const authStore = useAuthStore();
const toastStore = useToastStore();
const router = useRouter();

const sessions = ref<SessionDto[]>([]);
const loadingSessions = ref(true);

const totpSetup = ref<TotpSetupResponse | null>(null);
const totpCode = ref('');
const disableCode = ref('');
const totpBusy = ref(false);

function formatDate(iso: string) {
  return new Date(iso).toLocaleString(locale.value === 'ru' ? 'ru-RU' : 'en-US');
}

async function loadSessions() {
  loadingSessions.value = true;
  try {
    await authStore.fetchMe();
    sessions.value = await authStore.fetchSessions();
  } catch {
    router.push('/login');
  } finally {
    loadingSessions.value = false;
  }
}

onMounted(async () => {
  await authStore.restoreSessionIfAvailable();
  if (!authStore.isAuthenticated) {
    router.push('/login');
    return;
  }
  await loadSessions();
});

async function handleRevokeSession(sessionId: string) {
  try {
    await authStore.revokeSession(sessionId);
    toastStore.show(
      t('security.sessionEndedTitle'),
      t('security.sessionEndedBody'),
      'success',
    );
    await loadSessions();
  } catch (err: any) {
    toastStore.show(
      t('security.signOutFailedTitle'),
      err?.response?.data?.message || t('security.signOutFailedBody'),
      'error',
    );
  }
}

async function handleRevokeAll() {
  try {
    await authStore.revokeAllSessions();
    toastStore.show(
      t('security.signedOutAllTitle'),
      t('security.signedOutAllBody'),
      'info',
    );
    router.push('/login');
  } catch (err: any) {
    toastStore.show(
      t('security.errorTitle'),
      err?.response?.data?.message || t('security.revokeAllFailed'),
      'error',
    );
  }
}

async function handleStart2faSetup() {
  totpBusy.value = true;
  try {
    totpSetup.value = await authStore.setupTwoFactor();
  } catch (err: any) {
    toastStore.show(
      t('security.twoFaSetupErrorTitle'),
      err?.response?.data?.message || t('security.twoFaSetupErrorBody'),
      'error',
    );
  } finally {
    totpBusy.value = false;
  }
}

async function handleEnable2fa() {
  totpBusy.value = true;
  try {
    await authStore.enableTwoFactor(totpCode.value.trim());
    totpSetup.value = null;
    totpCode.value = '';
    toastStore.show(
      t('security.twoFaEnabledTitle'),
      t('security.twoFaEnabledBody'),
      'success',
    );
  } catch (err: any) {
    toastStore.show(
      t('security.invalidCodeTitle'),
      err?.response?.data?.message || t('security.invalidCodeBody'),
      'error',
    );
  } finally {
    totpBusy.value = false;
  }
}

async function handleDisable2fa() {
  totpBusy.value = true;
  try {
    await authStore.disableTwoFactor(disableCode.value.trim());
    disableCode.value = '';
    toastStore.show(
      t('security.twoFaDisabledTitle'),
      t('security.twoFaDisabledBody'),
      'info',
    );
  } catch (err: any) {
    toastStore.show(
      t('security.verificationFailedTitle'),
      err?.response?.data?.message || t('security.invalidCodeBody'),
      'error',
    );
  } finally {
    totpBusy.value = false;
  }
}
</script>

<template>
  <div class="max-w-4xl mx-auto space-y-6">
    <!-- Header -->
    <section
      class="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <h1 class="text-2xl font-extrabold text-white">
          {{ t('security.title') }}
        </h1>
        <p class="mt-1 text-xs text-slate-400">
          {{ t('security.subtitle') }}
        </p>
      </div>
      <div class="text-xs text-right text-slate-300">
        <div class="font-bold text-white">{{ authStore.user?.email }}</div>
        <div class="text-[11px] text-indigo-400">
          {{ t('security.accountLabel') }} {{ authStore.user?.role }}
        </div>
      </div>
    </section>

    <!-- Active Sessions Panel -->
    <section
      class="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4"
    >
      <div
        class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800 pb-4"
      >
        <div>
          <h2 class="text-lg font-bold text-white">
            {{ t('security.sessionsTitle', { count: sessions.length }) }}
          </h2>
          <p class="text-xs text-slate-400">
            {{ t('security.sessionsSubtitle') }}
          </p>
        </div>

        <button
          @click="handleRevokeAll"
          data-testid="revoke-all-sessions-btn"
          class="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25 transition"
        >
          {{ t('security.logoutAll') }}
        </button>
      </div>

      <div v-if="loadingSessions" class="py-6 text-center text-xs text-slate-400">
        {{ t('security.loadingSessions') }}
      </div>

      <div v-else-if="sessions.length === 0" class="py-6 text-center text-xs text-slate-400">
        {{ t('security.noSessions') }}
      </div>

      <div v-else class="space-y-3">
        <div
          v-for="s in sessions"
          :key="s.id"
          class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-4"
        >
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="text-sm font-bold text-white">{{
                s.deviceName
              }}</span>
              <span
                v-if="s.isCurrent"
                class="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300"
              >
                {{ t('security.currentDevice') }}
              </span>
            </div>
            <p class="text-xs text-slate-400">
              {{
                t('security.ipAddress', {
                  ip: s.ipAddress || t('security.ipUnavailable'),
                })
              }}
            </p>
            <p class="text-[11px] text-slate-500">
              {{
                t('security.signedInMeta', {
                  created: formatDate(s.createdAt),
                  last: formatDate(s.lastUsedAt),
                })
              }}
            </p>
          </div>

          <button
            @click="handleRevokeSession(s.id)"
            class="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-900/40 transition"
          >
            {{ t('security.signOutDevice') }}
          </button>
        </div>
      </div>
    </section>

    <!-- Two-Factor Authentication Panel -->
    <section
      class="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4"
    >
      <div class="flex items-center justify-between border-b border-slate-800 pb-4">
        <div>
          <div class="flex items-center gap-2">
            <h2 class="text-lg font-bold text-white">
              {{ t('security.twoFaTitle') }}
            </h2>
            <span
              v-if="authStore.isAdmin"
              class="rounded bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-300"
            >
              {{ t('security.recommended') }}
            </span>
          </div>
          <p class="mt-1 text-xs text-slate-400">
            {{ t('security.twoFaSubtitle') }}
          </p>
        </div>

        <span
          class="rounded-xl px-3 py-1.5 text-xs font-bold border"
          :class="
            authStore.user?.totpEnabled
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              : 'border-slate-700 bg-slate-950 text-slate-400'
          "
        >
          {{
            authStore.user?.totpEnabled
              ? t('security.twoFaEnabled')
              : t('security.twoFaOff')
          }}
        </span>
      </div>

      <!-- Already enabled: Disable flow -->
      <div v-if="authStore.user?.totpEnabled" class="space-y-3">
        <p class="text-xs text-slate-300">
          {{ t('security.twoFaActiveHint') }}
        </p>
        <form @submit.prevent="handleDisable2fa" class="flex flex-wrap gap-2">
          <input
            v-model="disableCode"
            type="text"
            inputmode="numeric"
            maxlength="6"
            required
            :placeholder="t('security.codePlaceholder')"
            class="w-40 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-center font-mono text-sm tracking-widest text-white"
          />
          <button
            type="submit"
            :disabled="totpBusy"
            class="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
          >
            {{ t('security.disable2fa') }}
          </button>
        </form>
      </div>

      <!-- Setup in progress: QR Code + Confirm -->
      <div
        v-else-if="totpSetup"
        class="grid grid-cols-1 gap-6 sm:grid-cols-2 items-center rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-5"
      >
        <div class="flex flex-col items-center gap-3">
          <img
            :src="totpSetup.qrCodeDataUrl"
            alt="Google Authenticator QR Code"
            class="h-44 w-44 rounded-xl bg-white p-2"
          />
          <div class="text-center">
            <span class="block text-[11px] text-slate-400">
              {{ t('security.manualKey') }}
            </span>
            <code class="text-xs font-mono font-bold text-indigo-300 select-all">
              {{ totpSetup.secret }}
            </code>
          </div>
        </div>

        <form @submit.prevent="handleEnable2fa" class="space-y-3">
          <p class="text-xs text-slate-300 leading-relaxed">
            {{ t('security.qrStep1') }} <strong>Google Authenticator</strong>.<br />
            {{ t('security.qrStep2') }}
          </p>
          <input
            v-model="totpCode"
            type="text"
            inputmode="numeric"
            maxlength="6"
            required
            placeholder="123456"
            class="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-center font-mono text-lg tracking-[0.4em] text-white"
          />
          <button
            type="submit"
            :disabled="totpBusy"
            class="w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {{ t('security.verifyActivate') }}
          </button>
        </form>
      </div>

      <!-- Not enabled yet: Start setup -->
      <div v-else>
        <button
          @click="handleStart2faSetup"
          :disabled="totpBusy"
          data-testid="setup-2fa-btn"
          class="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50 transition"
        >
          {{ t('security.enable2fa') }}
        </button>
      </div>
    </section>
  </div>
</template>
