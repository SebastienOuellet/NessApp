import nodemailer from 'nodemailer';

export interface Email {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

/** Développement : le courriel est affiché, jamais envoyé. */
export class ConsoleMailer implements Mailer {
  async send(email: Email): Promise<void> {
    console.log(`\n✉️  À : ${email.to}\nObjet : ${email.subject}\n\n${email.text}\n`);
  }
}

export interface SmtpOptions {
  readonly host: string;
  readonly port: number;
  readonly user: string;
  readonly password: string;
  readonly from: string;
}

/** SMTP2GO, comme l'ancienne app et Glov. Port 2525 : rarement bloqué par les hébergeurs. */
export class SmtpMailer implements Mailer {
  private readonly transport;
  private readonly from: string;

  constructor({ host, port, user, password, from }: SmtpOptions) {
    this.transport = nodemailer.createTransport({ host, port, secure: port === 465, requireTLS: port !== 465, auth: { user, pass: password } });
    this.from = from;
  }

  async send({ to, subject, text, html }: Email): Promise<void> {
    await this.transport.sendMail({ from: this.from, to, subject, text, html });
  }
}

/** Hors production, tout part vers UNE adresse de test. */
export class RedirectMailer implements Mailer {
  private readonly inner: Mailer;
  private readonly to: string;

  constructor(inner: Mailer, to: string) {
    this.inner = inner;
    this.to = to;
  }

  send(email: Email): Promise<void> {
    return this.inner.send({ ...email, to: this.to, subject: `[DEV → ${email.to}] ${email.subject}` });
  }
}
