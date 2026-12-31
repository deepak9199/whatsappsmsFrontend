import { Component, OnDestroy, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { createClient } from '@supabase/supabase-js';
import QRCode from 'qrcode';
import { environment } from '../environments/environment';

const db = createClient(environment.supabaseUrl, environment.supabaseAnonKey);

const LABELS: Record<string, string> = {
  new: 'Starting', qr: 'Waiting for scan', connected: 'Connected', reconnecting: 'Reconnecting',
  logged_out: 'Logged out', restricted: 'Restricted by WhatsApp', replaced: 'Opened elsewhere', qr_expired: 'QR expired',
};

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  template: `
  <header><h1>Message desk</h1>
    @if (user()) { <button class="plain" (click)="signOut()">Sign out</button> }
  </header>
  @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

  @if (recovering()) {
    <section class="narrow">
      <input type="password" [(ngModel)]="newPassword" placeholder="New password (8+ characters)" aria-label="New password">
      <button [disabled]="newPassword.length < 8" (click)="savePassword()">Save new password</button>
    </section>
  } @else if (!user()) {
    <section class="narrow">
      <input type="email" [(ngModel)]="email" placeholder="Email" aria-label="Email">
      <input type="password" [(ngModel)]="password" placeholder="Password" aria-label="Password">
      <button (click)="signIn()">Sign in</button>
      <button class="plain" (click)="signUp()">Create account</button>
      <button class="plain" (click)="forgot()">Forgot password</button>
    </section>
  } @else {
    <main>
      <nav>
        @for (s of sessions(); track s.id; let i = $index) {
          <button class="number" [class.active]="s.id === selected()" (click)="select(s.id)">
            {{ s.phone || 'Number ' + (i + 1) }} <small [attr.data-state]="s.status">{{ label(s.status) }}</small>
          </button>
        }
        <input [(ngModel)]="newNumber" inputmode="numeric" placeholder="WhatsApp number with country code, e.g. 919800000000" aria-label="WhatsApp number to add">
        <button [disabled]="!newNumber.trim()" (click)="addNumber()">Add number</button>
      </nav>

      @if (current(); as s) {
        <div>
          @if (s.status === 'logged_out' && s.note) { <p class="error">{{ s.note }}</p> }
          @if (s.status === 'qr' && qr()) {
            <section class="scan">
              <img [src]="qr()" alt="WhatsApp QR code" width="260" height="260">
              <p>On your phone, open WhatsApp, then Linked devices, then Link a device. Scan this code.</p>
              <p>This is not an official WhatsApp service. Your number can be restricted or banned.</p>
            </section>
          }
          @if (s.status === 'restricted') { <p class="error">WhatsApp has limited this number. Sending is stopped. Check the phone.</p> }
          <button class="plain" (click)="deleteData()">Delete all my data</button>
          <h2>API access</h2>
          <button class="plain" (click)="newKey()">Create API key</button>
          <button class="plain" (click)="revokeKeys()">Revoke all keys</button>
          <input [(ngModel)]="hook" placeholder="Webhook URL (https)" aria-label="Webhook URL">
          <button class="plain" (click)="saveHook()">Save webhook</button>
          @if (secret()) { <p>Copy this now, it is shown once: <code style="overflow-wrap:anywhere">{{ secret() }}</code></p> }
          <p>Session ID for API calls: <code>{{ s.id }}</code></p>

          @if (s.status === 'qr_expired' || s.status === 'logged_out') {
            <button (click)="refreshQr()">Refresh QR</button>
          }
          @if (['new','qr','qr_expired','logged_out'].includes(s.status)) {
            <button class="plain" (click)="removeNumber()">Delete this number</button>
          }
          @if (s.status !== 'logged_out') { <button class="plain" (click)="logout()">Log out this number</button> }

          <h2>Add a contact</h2>
          <input [(ngModel)]="newPhone" placeholder="Phone with country code, e.g. 919800000000" aria-label="Phone">
          <label><input type="checkbox" [(ngModel)]="consent"> This person agreed to get my messages</label>
          <button [disabled]="!consent" (click)="addContact()">Add contact</button>

          <h2>Send a message</h2>
          <select [(ngModel)]="to" aria-label="Contact">
            <option value="">Choose a contact</option>
            @for (c of contacts(); track c.phone) {
              <option [value]="c.phone" [disabled]="!!c.opted_out_at">{{ c.phone }}{{ c.opted_out_at ? ' (stopped)' : '' }}</option>
            }
          </select>
          <textarea [(ngModel)]="body" rows="3" maxlength="4096" aria-label="Message"></textarea>
          <input type="file" accept="image/jpeg,image/png,application/pdf" aria-label="Attachment" #picker (change)="file = picker.files?.[0]; picked = picker">
          <button [disabled]="!to || !body.trim()" (click)="send()">Send message</button>

          <h2>Recent messages</h2>
          @for (m of messages(); track m.id) {
            <p class="row"><b>{{ m.phone }}</b> <span>{{ m.body }}</span> <small>{{ m.status }}</small></p>
          } @empty { <p>No messages yet.</p> }
        </div>
      } @else { <p>Add a number to get your QR code.</p> }
    </main>
  }`,
  styles: `
    :host { display:block; max-width:60rem; margin:auto; padding:1rem; color:#14233b; font:16px/1.5 'IBM Plex Sans', system-ui, sans-serif; }
    header { display:flex; justify-content:space-between; align-items:center; border-bottom:3px solid #14233b; }
    main { display:grid; grid-template-columns:14rem 1fr; gap:2rem; margin-top:1rem; }
    nav, .narrow { display:flex; flex-direction:column; gap:.5rem; align-items:stretch; }
    .narrow { max-width:20rem; margin-top:2rem; }
    input:not([type=checkbox]), select, textarea { display:block; width:100%; box-sizing:border-box; margin:.4rem 0; padding:.6rem; font:inherit; border:1px solid #8b97aa; border-radius:4px; }
    label { display:block; margin:.4rem 0; }
    button { padding:.55rem 1rem; font:inherit; background:#14233b; color:#fff; border:1px solid #14233b; border-radius:4px; cursor:pointer; }
    button:disabled { opacity:.45; cursor:default; }
    .plain, .number { background:transparent; color:#14233b; }
    .number { text-align:left; }
    .active { border-left:6px solid #14233b; }
    small { display:block; color:#56647a; }
    small[data-state=connected] { color:#08703c; font-weight:600; }
    .scan { text-align:center; }
    .error { color:#a3231b; }
    .row { display:grid; grid-template-columns:9rem 1fr auto; gap:.75rem; border-bottom:1px solid #d5dbe5; padding-bottom:.4rem; overflow-wrap:anywhere; }
    @media (max-width:640px) { main, .row { grid-template-columns:1fr; } }
  `,
})
export class App implements OnDestroy {
  user = signal<string | null>(null);
  sessions = signal<any[]>([]);
  selected = signal<string | null>(null);
  contacts = signal<any[]>([]);
  messages = signal<any[]>([]);
  qr = signal('');
  newNumber = '';
  recovering = signal(false);
  newPassword = '';
  file?: File;
  picked?: HTMLInputElement;
  secret = signal('');
  hook = '';
  error = signal('');
  email = ''; password = ''; newPhone = ''; consent = false; to = ''; body = '';
  private timer = setInterval(() => this.refresh(), 3000);
  private auth = db.auth.onAuthStateChange((e, s) => {
    if (e === 'PASSWORD_RECOVERY') this.recovering.set(true);
    this.user.set(s?.user.id ?? null);
    if (e === 'SIGNED_OUT') this.error.set('');
    setTimeout(() => this.refresh()); // run outside the auth callback to avoid a lock
  });

  ngOnDestroy() { clearInterval(this.timer); this.auth.data.subscription.unsubscribe(); }
  label = (s: string) => LABELS[s] ?? s;
  current = () => this.sessions().find(s => s.id === this.selected());

  private check(r: { data: any; error: any }): any {
    this.error.set(r.error?.message ?? '');
    if (r.error) throw r.error;
    return r.data;
  }

  // Polling keeps this simple for testing. Switch to Realtime Broadcast before scaling.
  async refresh() {
    const user = this.user();
    if (!user) { this.sessions.set([]); this.selected.set(null); this.contacts.set([]); this.messages.set([]); this.qr.set(''); return; }
    const list = await db.from('wa_sessions').select('id,phone,status,qr,note').order('created_at');
    if (this.user() !== user) return; // signed out while loading
    this.sessions.set(this.check(list) ?? []);
    const id = this.selected() ?? this.sessions()[0]?.id;
    if (!id) return;
    this.selected.set(id);
    const [c, m] = await Promise.all([
      db.from('contacts').select('phone,opted_out_at').eq('session_id', id),
      db.from('messages').select('id,phone,body,status').eq('session_id', id)
        .gte('created_at', new Date(Date.now() - 7 * 86_400_000).toISOString()).order('id', { ascending: false }).limit(10),
    ]);
    if (this.user() !== user || this.selected() !== id) return;
    this.contacts.set(this.check(c) ?? []);
    this.messages.set(this.check(m) ?? []);
    const code = this.current()?.qr;
    this.qr.set(code ? await QRCode.toDataURL(code, { width: 260 }) : '');
  }

  select(id: string) {
    this.selected.set(id); this.to = ''; this.file = undefined; if (this.picked) this.picked.value = ''; this.contacts.set([]); this.messages.set([]); this.qr.set('');
    this.refresh();
  }
  async signIn() { this.check(await db.auth.signInWithPassword({ email: this.email, password: this.password })); }
  async signUp() {
    this.check(await db.auth.signUp({ email: this.email, password: this.password }));
    this.error.set('Account created. If email confirmation is on, confirm it, then sign in.');
  }
  async forgot() {
    this.check(await db.auth.resetPasswordForEmail(this.email, { redirectTo: document.baseURI }));
    this.error.set('If that account exists, a reset link has been emailed.');
  }
  async savePassword() {
    this.check(await db.auth.updateUser({ password: this.newPassword }));
    this.newPassword = ''; this.recovering.set(false);
  }
  async signOut() { this.secret.set(''); await db.auth.signOut(); } // WhatsApp stays linked
  async addNumber() {
    const phone = this.newNumber.replace(/\D/g, '');
    const found = this.sessions().find(s => s.phone === phone);
    if (found) { this.select(found.id); alert('This number is already added.'); return; }
    const { data: id, error } = await db.rpc('create_session', { p_phone: phone });
    if (error) { alert(error.message); return; }
    this.newNumber = '';
    this.select(id);
  }
  async logout() {
    if (!confirm('Unlink this number from WhatsApp?')) return;
    this.check(await db.rpc('logout_session', { p_id: this.selected() }));
  }
  async newKey() { this.secret.set(this.check(await db.rpc('create_api_key'))); }
  async revokeKeys() { this.check(await db.rpc('revoke_api_keys')); this.secret.set(''); }
  async saveHook() { this.secret.set(this.check(await db.rpc('set_webhook', { p_url: this.hook.trim() }))); }
  async deleteData() {
    if (!confirm('Permanently delete your numbers, contacts, messages and keys?')) return;
    this.check(await db.rpc('delete_my_data'));
    for (;;) {
      const files = this.check(await db.storage.from('media').list(this.user()!)) ?? [];
      if (!files.length) break;
      const gone = this.check(await db.storage.from('media').remove(files.map((f: { name: string }) => `${this.user()}/${f.name}`)));
      if (!gone?.length) break;
    }
    this.selected.set(null); this.secret.set(''); this.contacts.set([]); this.messages.set([]); this.refresh();
  }
  async refreshQr() {
    this.check(await db.rpc('refresh_qr', { p_id: this.selected() }));
    this.qr.set('');
    this.refresh();
  }
  async removeNumber() {
    if (!confirm('Delete this number with its contacts and messages?')) return;
    this.check(await db.rpc('delete_number', { p_id: this.selected() }));
    this.selected.set(null); this.contacts.set([]); this.messages.set([]); this.qr.set('');
    this.refresh();
  }
  async addContact() {
    this.check(await db.from('contacts').insert({
      session_id: this.selected(), phone: this.newPhone.replace(/\D/g, ''), opted_in_at: new Date().toISOString(),
    }));
    this.newPhone = ''; this.consent = false; this.refresh();
  }
  async send() {
    let media: string | null = null;
    if (this.file) {
      media = `${this.user()}/${crypto.randomUUID()}.${this.file.name.split('.').pop()}`;
      this.check(await db.storage.from('media').upload(media, this.file));
    }
    this.check(await db.rpc('send_message', { p_session: this.selected(), p_phone: this.to, p_body: this.body.trim(), p_media: media }));
    this.file = undefined;
    if (this.picked) this.picked.value = '';
    this.body = ''; this.refresh();
  }
}
