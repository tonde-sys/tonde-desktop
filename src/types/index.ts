// ============================================================
// TONDE DESKTOP — Core Domain Types
// ============================================================

// ------ TICKET ------

export type TicketStatus =
  | "WAITING"
  | "CALLED"
  | "PROCESSING"
  | "INCOMPLETE"
  | "COMPLETED"
  | "ABSENT"
  | "CANCELLED";

export type TicketPriority = 0 | 1 | 2;

export interface Ticket {
  id: string;
  number: string;
  status: TicketStatus;
  priority: TicketPriority;
  requested_priority?: TicketPriority;
  created_at: string;
  called_at?: string;
  served_at?: string;
  closed_at?: string;
  service_id: string;
  branch_id: string;
  user_id?: string;
  wait_time_minutes?: number;
  processing_time_minutes?: number;

  // ------ Moteur d'absence et de reprise (spécification §5.1) ------
  // Valeurs SERVEUR. Le poste ne les recalcule jamais : il s'en sert pour
  // savoir QUAND agir (grâce), pas pour décider À LA PLACE du serveur.
  //
  // `grace_expires_at` : instant à partir duquel « Client absent » est autorisé.
  // Sans elle, le poste comparerait `called_at + 90 s` et se tromperait dès que
  // la valeur change côté serveur (une relance repousse cette échéance).
  grace_expires_at?: string;
  // `recovery_expires_at` : fin de la fenêtre de retour du client.
  recovery_expires_at?: string;
  // Nombre d'appels manqués déjà consommés (plafond : 2).
  missed_count?: number;
  // Ordre de passage monotone. Remplace le tri par `created_at`, qui ne
  // reproduisait pas exactement l'ordre du serveur à la milliseconde près.
  queue_sequence?: number;
  // Vrai quand le ticket existe en base mais n'a pas pu entrer dans la file
  // Redis : `position` vaut alors 0 et il ne faut pas l'afficher.
  queue_degraded?: boolean;

  // Reprise encore possible (fenêtre ouverte, plafond d'absences non
  // atteint). Fourni par `GET /tickets/held` : le poste ne le devine pas.
  recovery_allowed?: boolean;
  // Libellés serveur affichés dans le panneau « En suspens ».
  service_name?: string;
  counter_name?: string;

  // ── Identité du client (anti-fraude) ──────────────────────
  // Affichés au guichetier lors de l'appel pour vérifier que la personne
  // présente correspond à celle qui a pris le ticket.
  client_name?: string;
  client_phone?: string;
}

// ------ RESOURCE (RESSOURCE ASSIGNABLE) ------
// Une ressource est un professionnel (médecin, agent spécialisé…) ou une
// salle rattachée à une agence. Elle est optionnelle sur un créneau/guichet :
// les guichets collectifs sans ressource continuent de fonctionner normalement.

export type ResourceType = "staff" | "room" | "equipment";

export interface Resource {
  id: string;
  name: string;
  type: ResourceType;
  branch_id: string;
  is_active: boolean;
  description?: string;
}

// ------ COUNTER (GUICHET) ------

export type CounterStatus = "OPEN" | "PAUSED" | "CLOSED";

export interface Counter {
  id: string;
  number: number;
  name: string;
  description?: string;
  status: CounterStatus;
  service_ids: string[];
  agent_id?: string;
  agent_name?: string;
  branch_id: string;
  is_active?: boolean;
  /** Heure ISO de reprise annoncée aux clients quand le guichet est en pause. */
  paused_until?: string | null;
  current_ticket?: Ticket;
  current_ticket_id?: string | null;
  /**
   * Ressource assignée à ce guichet (professionnel ou salle), optionnelle.
   * `null` ou absent = guichet collectif, comportement inchangé.
   */
  resource_id?: string | null;
  resource?: Resource;
}

// ------ EMPLOYEE ------

export type EmployeeRole = "Agent" | "Supervisor" | "BranchAdmin" | "OrgAdmin";

export interface Employee {
  id: string;
  name: string;
  email: string;
  role: EmployeeRole;
  is_active: boolean;
  branch_id: string;
  counter_id?: string;
  avatar_url?: string;
}

// ------ SERVICE ------

export interface Service {
  id: string;
  name: string;
  code: string;
  description?: string;
  branch_id: string;
  is_active: boolean;
  avg_processing_minutes?: number;
}

// ------ BRANCH (AGENCE) ------

export interface Branch {
  id: string;
  name: string;
  code: string;
  address?: string;
  organization_id: string;
  timezone: string;
  is_active: boolean;
}

// ------ QUEUE ------

/**
 * Capacité d'un créneau de service (Lot B tâche 2).
 *
 * Le serveur est la seule autorité sur ces valeurs : le poste ne les calcule
 * jamais lui-même. Champs optionnels pour rester compatibles avec les backends
 * qui ne les exposent pas encore.
 *
 * - `capacity`      : nombre total de places du créneau (null = illimité)
 * - `pending_count` : réservations en attente de confirmation qui bloquent
 *                     temporairement une place (durée max. configurée backend)
 * - `confirmed_count`: réservations confirmées qui consomment définitivement
 *                     une place
 * - `available`     : true = au moins une place libre (réservable) ;
 *                     false = créneau complet (pending + confirmed >= capacity)
 */
export interface SlotCapacity {
  capacity: number | null;
  pending_count: number;
  confirmed_count: number;
  available: boolean;
}

export interface Queue {
  service_id: string;
  service_name: string;
  ticket_prefix?: string;
  waiting_count: number;
  called_count: number;
  last_called_number?: string;
  estimated_wait_minutes?: number;
  tickets: Ticket[];
  /**
   * Capacité du créneau en cours (Lot B tâche 2).
   * Absent ou null = le backend ne l'expose pas encore : comportement inchangé.
   */
  slot_capacity?: SlotCapacity | null;
  /**
   * Créneau ouvert ou fermé (Lot B tâche 3 — récurrences renforcées).
   * `true` par défaut (absent = ouvert) pour rester compatible avec les
   * backends qui ne l'exposent pas encore.
   * `false` = créneau non généré ou fermé par une règle de récurrence :
   * l'agent voit pourquoi la file est vide sans pouvoir agir.
   */
  is_open?: boolean;
  /**
   * Raison de la fermeture fournie par le serveur (Lot B tâche 3).
   * Ne jamais la deviner côté client : si absente, ne rien afficher.
   *
   * - `holiday`           : jour férié — aucun créneau généré ce jour
   * - `exceptional_closure`: fermeture exceptionnelle de l'agence
   * - `resource_absent`   : le professionnel assigné (tâche 1) est absent
   * - `schedule`          : hors des horaires d'ouverture habituels
   */
  closure_reason?: SlotClosureReason | null;
}

/**
 * Raisons pour lesquelles un créneau de service est fermé (Lot B tâche 3).
 * Valeurs serveur — le poste ne les calcule jamais.
 */
export type SlotClosureReason =
  | "holiday"
  | "exceptional_closure"
  | "resource_absent"
  | "schedule";

// ------ BOOKING (RDV) — Tâche 5 ------
//
// Un Booking est une réservation sur un créneau (Slot), distincte d'un Ticket
// de file d'attente. Les deux concepts restent séparés dans le code.
//
// Origine de la réservation :
// - `self_service`  : réservation autonome depuis l'app mobile visiteur
// - `staff_created` : réservation enregistrée par un agent pour un visiteur
//                    sans compte TONDE (téléphone, guichet, accueil)

export type BookingOrigin = "self_service" | "staff_created";

export type BookingStatus =
  | "pending"      // en attente de confirmation — bloque temporairement une place
  | "confirmed"    // confirmée — place définitivement consommée
  | "cancelled"    // annulée (par le visiteur, l'agent, ou expiration pending)
  | "absent"       // visiteur absent au rendez-vous
  | "completed";   // service rendu

/**
 * Identité de contact minimale d'un visiteur sans compte TONDE.
 * Obligatoire pour les réservations `staff_created`.
 * Ne crée jamais de compte TONDE automatiquement.
 */
export interface ContactInfo {
  /** Nom complet du visiteur — requis. */
  name: string;
  /** Numéro de téléphone — requis (au moins un des deux : phone ou email). */
  phone?: string;
  /** Adresse e-mail — optionnelle. */
  email?: string;
}

/**
 * Réservation sur un créneau de service (Lot B tâche 5).
 * Suit la machine à états §3 du guide Lot B.
 */
export interface Booking {
  id: string;
  slot_id: string;
  service_id: string;
  service_name?: string;
  branch_id: string;
  status: BookingStatus;
  origin: BookingOrigin;
  /** Présent uniquement si `origin === "self_service"` et visiteur authentifié. */
  user_id?: string;
  /** Présent uniquement si `origin === "staff_created"`. */
  contact?: ContactInfo;
  created_at: string;
  confirmed_at?: string;
  cancelled_at?: string;
  cancellation_reason?: string;
  /** Créneau associé — fourni à la création, optionnel après. */
  slot_start?: string;
  slot_end?: string;
}

/**
 * Données nécessaires pour créer une réservation `staff_created`.
 */
export interface StaffBookingPayload {
  slot_id: string;
  service_id: string;
  contact: ContactInfo;
}

export interface AgentStats {
  agent_id: string;
  date: string;
  tickets_served: number;
  avg_processing_time_minutes: number;
  total_processing_time_minutes: number;
  absent_count: number;
  transferred_count: number;
}

// ------ WEBSOCKET EVENTS ------

export type WebSocketEventType =
  | "TICKET_CALLED"
  | "QUEUE_UPDATE"
  | "COUNTER_QUEUE_CHANGED"
  | "COUNTER_OPEN"
  | "COUNTER_CLOSE"
  | "COUNTER_PAUSE"
  | "COUNTER_RESUME"
  | "COUNTER_STATUS"
  | "TICKET_TRANSFERRED"
  | "AGENT_MESSAGE"
  | "SYNC_REQUIRED";

export interface WebSocketEvent<T = unknown> {
  type: WebSocketEventType;
  payload: T;
  branch_id: string;
  timestamp: string;
}

export interface TicketCalledPayload {
  ticket: Ticket;
  counter_id: string;
  agent_id: string;
}

export interface QueueUpdatePayload {
  service_id: string;
  waiting_count: number;
  tickets: Ticket[];
  /** Capacité du créneau (Lot B tâche 2) — optionnel, absent sur anciens backends. */
  slot_capacity?: SlotCapacity | null;
  /** Créneau ouvert/fermé et raison (Lot B tâche 3) — optionnel. */
  is_open?: boolean;
  closure_reason?: SlotClosureReason | null;
}

export interface CounterStatusPayload {
  counter: Counter;
}

export interface CounterAvailabilityPayload {
  agency_id: string;
  counter_id: string;
  counter_name: string;
  paused_until: string | null;
}

export interface CounterQueueChangedPayload {
  agency_id: string;
  service_id: string;
  reason: string;
  ticket_number: string | null;
  status: string | null;
  counter_id: string | null;
  counter_name: string | null;
}

export interface AgentMessagePayload {
  from_supervisor_id: string;
  from_supervisor_name: string;
  message: string;
  counter_id: string;
}

// ------ OFFLINE SYNC ------

export type SyncActionType =
  | "CALL_TICKET"
  | "START_SERVING"
  | "RECALL_TICKET"
  | "MARK_ABSENT"
  | "MARK_INCOMPLETE"
  | "COMPLETE_TICKET"
  | "TRANSFER_TICKET"
  | "PAUSE_COUNTER"
  | "RESUME_COUNTER"
  | "OPEN_COUNTER"
  | "CLOSE_COUNTER";

export type SyncStatus = "PENDING" | "SYNCING" | "DONE" | "FAILED";

export interface SyncQueueItem {
  id: string;
  action: SyncActionType;
  payload: Record<string, unknown>;
  created_at: string;
  synced_at?: string;
  status: SyncStatus;
  retry_count: number;
  error?: string;
  /**
   * Clé d'idempotence (Lot B tâche 6).
   * Générée UNE FOIS à la création de l'item, jamais régénérée au retry.
   * Envoyée dans le header `Idempotency-Key` : le backend rejette un
   * doublon avec la même clé → pas de double réservation/action.
   */
  idempotency_key?: string;
  /**
   * Identité de l'agent qui a créé l'action (audit / journalisation).
   * Distinct de `payload.user_id` qui est l'identifiant métier :
   * `actor_id` est l'identifiant de session au moment de la création.
   */
  actor_id?: string;
  actor_name?: string;
}

// ------ AUTH ------

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: EmployeeRole;
  branch_id: string;
  branch_name: string;
  counter_id?: string;
  token: string;
  refresh_token?: string;
  token_expires_at: string;
  /**
   * Fuseau horaire IANA de l'agence (Lot B tâche 6).
   * Ex. "Africa/Bujumbura". Absent si le backend ne le fournit pas encore.
   * Utilisé pour afficher les horaires de créneaux dans le bon fuseau.
   */
  branch_timezone?: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

// ------ UI STATE ------

export type ConnectionStatus = "CONNECTED" | "DISCONNECTED" | "RECONNECTING";

export interface Notification {
  id: string;
  type: "info" | "success" | "warning" | "error";
  title: string;
  message?: string;
  duration?: number;
  created_at: string;
}

export interface TransferDialogData {
  ticket: Ticket;
  available_counters: Counter[];
  available_services: Service[];
}
