# Entity relationship diagrams

Generated from the Prisma schema by `node infrastructure/scripts/er-diagrams.mjs`. Do not edit.
Each diagram shows the tables one migration introduced and the tables they point to.
Columns, constraints and triggers are in the migration files.

## Tenant hierarchy

```mermaid
erDiagram
  Organization
  Organization ||--o{ Facility : "organizationId"
  Facility ||--o{ Branch : "organizationId, facilityId"
```

## Identity and audit

```mermaid
erDiagram
  User
  Role
  Permission
  Role ||--o{ RolePermission : "roleKey"
  Permission ||--o{ RolePermission : "permissionKey"
  User ||--o{ UserRole : "userId"
  Role ||--o{ UserRole : "roleKey"
  Organization |o--o{ UserRole : "organizationId"
  Facility |o--o{ UserRole : "organizationId, facilityId"
  Branch |o--o{ UserRole : "facilityId, branchId"
  User ||--o{ UserSession : "userId"
  UserRole |o--o{ UserSession : "assignmentId"
  UserSession ||--o{ RefreshToken : "sessionId"
  User ||--o{ AccountToken : "userId"
  User ||--o{ MfaRecoveryCode : "userId"
  AuditLog
```

## Platform administration

```mermaid
erDiagram
  SubscriptionPlan
  Organization ||--o{ OrganizationSubscription : "organizationId"
  SubscriptionPlan ||--o{ OrganizationSubscription : "planId"
  PlatformSetting
```

## Operations residents admissions

```mermaid
erDiagram
  Facility ||--o{ Department : "organizationId, facilityId"
  Branch |o--o{ Department : "facilityId, branchId"
  User |o--o{ Department : "headUserId"
  Facility ||--o{ FacilityService : "organizationId, facilityId"
  Facility ||--o{ FacilitySettings : "organizationId, facilityId"
  Organization ||--o{ Resident : "organizationId"
  Facility ||--o{ Resident : "organizationId, facilityId"
  Branch |o--o{ Resident : "facilityId, branchId"
  Resident ||--o{ ResidentContact : "residentId"
  Resident ||--o{ ResidentConsent : "residentId"
  Resident ||--o{ ResidentAssignment : "residentId"
  User ||--o{ ResidentAssignment : "userId"
  Resident ||--o{ ResidentStatusHistory : "residentId"
  Resident ||--o{ ResidentTransfer : "residentId"
  Resident ||--o{ DischargeRecord : "residentId"
  Facility ||--o{ AdmissionEnquiry : "organizationId, facilityId"
  Branch |o--o{ AdmissionEnquiry : "facilityId, branchId"
  Facility ||--o{ AdmissionApplication : "organizationId, facilityId"
  Branch |o--o{ AdmissionApplication : "facilityId, branchId"
  AdmissionEnquiry |o--o{ AdmissionApplication : "enquiryId"
  Resident |o--o{ AdmissionApplication : "residentId"
  AdmissionApplication ||--o{ AdmissionAssessment : "applicationId"
  AdmissionApplication ||--o{ AdmissionEvent : "applicationId"
  Resident |o--o{ ResidentDocument : "residentId"
  AdmissionApplication |o--o{ ResidentDocument : "applicationId"
  ResidentDocument |o--o{ ResidentDocument : "replacesId"
  ReferenceCounter
```

## Rooms and beds

```mermaid
erDiagram
  Facility ||--o{ Building : "organizationId, facilityId"
  Branch |o--o{ Building : "facilityId, branchId"
  Building ||--o{ Floor : "buildingId"
  RoomType
  Facility ||--o{ Room : "organizationId, facilityId"
  Floor ||--o{ Room : "floorId"
  RoomType |o--o{ Room : "roomTypeId"
  Room ||--o{ Bed : "roomId"
  Bed ||--o{ BedAllocation : "bedId"
  Resident ||--o{ BedAllocation : "residentId"
  Bed ||--o{ BedReservation : "bedId"
  Resident ||--o{ BedReservation : "residentId"
  Room ||--o{ RoomInspection : "roomId"
```

## Care plans and daily care

```mermaid
erDiagram
  Resident ||--o{ CareAssessment : "residentId"
  Resident ||--o{ CarePlan : "residentId"
  CarePlan ||--o{ CareGoal : "planId"
  CareGoal ||--o{ CareGoalProgress : "goalId"
  CarePlan ||--o{ CareActivity : "planId"
  CarePlan ||--o{ CarePlanReview : "planId"
  CareTemplate
  CareTemplate ||--o{ CareTemplateActivity : "templateId"
  Resident ||--o{ CareRecord : "residentId"
  CareActivity |o--o{ CareRecord : "activityId"
  CareRecord |o--o{ CareRecord : "correctsId"
  Resident ||--o{ CareObservation : "residentId"
  Resident |o--o{ CareTask : "residentId"
  Department |o--o{ CareTask : "departmentId"
  Handover
  Handover ||--o{ HandoverItem : "handoverId"
  Resident ||--o{ HandoverItem : "residentId"
  Handover ||--o{ HandoverAcknowledgement : "handoverId"
```

## Clinical rehabilitation incidents

```mermaid
erDiagram
  Resident ||--o{ ClinicalRecord : "residentId"
  ClinicalRecord ||--o{ ClinicalRecordVersion : "recordId"
  Resident ||--o{ Allergy : "residentId"
  Resident ||--o{ AllergyEvent : "residentId"
  Allergy |o--o{ AllergyEvent : "allergyId"
  Resident ||--o{ VitalSet : "residentId"
  VitalSet |o--o{ VitalSet : "correctsId"
  Organization ||--o{ VitalThreshold : "organizationId"
  Resident |o--o{ VitalThreshold : "residentId"
  Resident ||--o{ ClinicalEscalation : "residentId"
  Resident ||--o{ LabRequest : "residentId"
  LabRequest ||--o{ LabResult : "requestId"
  ResidentDocument |o--o{ LabResult : "documentId"
  Resident ||--o{ RehabPlan : "residentId"
  RehabPlan ||--o{ RehabGoal : "planId"
  RehabPlan ||--o{ RehabExercise : "planId"
  RehabGoal ||--o{ RehabProgress : "goalId"
  Resident ||--o{ TherapySession : "residentId"
  RehabPlan |o--o{ TherapySession : "planId"
  Resident ||--o{ AssistiveEquipment : "residentId"
  Facility ||--o{ Incident : "organizationId, facilityId"
  Branch |o--o{ Incident : "facilityId, branchId"
  Resident |o--o{ Incident : "residentId"
  Incident ||--o{ IncidentEvent : "incidentId"
  ResidentDocument |o--o{ IncidentEvent : "documentId"
  Incident ||--o{ IncidentAction : "incidentId"
  Facility ||--o{ EmergencyAlert : "organizationId, facilityId"
  Branch |o--o{ EmergencyAlert : "facilityId, branchId"
  Resident |o--o{ EmergencyAlert : "residentId"
  Incident |o--o{ EmergencyAlert : "incidentId"
  EmergencyAlert ||--o{ EmergencyResponder : "alertId"
  EmergencyAlert ||--o{ EmergencyEvent : "alertId"
  Facility ||--o{ EmergencyInstruction : "organizationId, facilityId"
```

## Medication and pharmacy

```mermaid
erDiagram
  Organization ||--o{ Medication : "organizationId"
  Medication ||--o{ MedicationStockLevel : "medicationId"
  Facility ||--o{ MedicationBatch : "organizationId, facilityId"
  Medication ||--o{ MedicationBatch : "medicationId"
  MedicationBatch ||--o{ StockMovement : "batchId"
  Dispensing |o--o{ StockMovement : "dispensingId"
  Resident ||--o{ Prescription : "residentId"
  Medication ||--o{ Prescription : "medicationId"
  Prescription |o--o{ Prescription : "replacesId"
  Prescription ||--o{ PrescriptionEvent : "prescriptionId"
  Prescription ||--o{ DispenseRequest : "prescriptionId"
  Prescription ||--o{ Dispensing : "prescriptionId"
  MedicationBatch ||--o{ Dispensing : "batchId"
  DispenseRequest |o--o{ Dispensing : "requestId"
  Dispensing ||--o{ MedicationReturn : "dispensingId"
  Prescription ||--o{ MedicationAdministration : "prescriptionId"
  Resident ||--o{ MedicationAdministration : "residentId"
  MedicationAdministration |o--o{ MedicationAdministration : "correctsId"
  IdempotencyRecord
```

## Workforce payroll scheduling

```mermaid
erDiagram
  User ||--o{ Employee : "userId"
  Facility ||--o{ Employee : "organizationId, facilityId"
  Branch |o--o{ Employee : "facilityId, branchId"
  Department |o--o{ Employee : "departmentId"
  Employee ||--o{ EmploymentContract : "employeeId"
  Employee ||--o{ EmployeeChecklistItem : "employeeId"
  Employee ||--o{ StaffCredential : "employeeId"
  EmployeeDocument |o--o{ StaffCredential : "documentId"
  Employee ||--o{ EmployeeDocument : "employeeId"
  Employee ||--o{ PerformanceReview : "employeeId"
  Employee ||--o{ AttendanceEntry : "employeeId"
  AttendanceEntry |o--o{ AttendanceEntry : "correctsId"
  Employee ||--o{ LeaveBalance : "employeeId"
  Employee ||--o{ LeaveRequest : "employeeId"
  EmployeeDocument |o--o{ LeaveRequest : "documentId"
  Employee ||--o{ SalaryStructure : "employeeId"
  Organization ||--o{ PayrollRule : "organizationId"
  Organization ||--o{ PayrollRun : "organizationId"
  PayrollRun ||--o{ PayrollLine : "runId"
  Employee ||--o{ PayrollLine : "employeeId"
  Facility ||--o{ ShiftPattern : "organizationId, facilityId"
  Facility ||--o{ Shift : "organizationId, facilityId"
  Branch |o--o{ Shift : "facilityId, branchId"
  ShiftPattern |o--o{ Shift : "patternId"
  Shift ||--o{ ShiftSwap : "shiftId"
  Availability
  Facility ||--o{ Appointment : "organizationId, facilityId"
  Branch |o--o{ Appointment : "facilityId, branchId"
  Resident |o--o{ Appointment : "residentId"
  Appointment ||--o{ AppointmentAttendee : "appointmentId"
  Appointment ||--o{ AppointmentEvent : "appointmentId"
  CareTask ||--o{ TaskChecklistItem : "taskId"
  CareTask ||--o{ TaskComment : "taskId"
  CareTask ||--o{ TaskAttachment : "taskId"
  CareTask ||--o{ TaskEvent : "taskId"
```

## Meals engagement transport

```mermaid
erDiagram
  Resident ||--o{ NutritionAssessment : "residentId"
  Resident ||--o{ DietPlan : "residentId"
  DietPlan ||--o{ DietPlanReview : "planId"
  Organization ||--o{ Ingredient : "organizationId"
  Organization ||--o{ Recipe : "organizationId"
  Recipe ||--o{ RecipeIngredient : "recipeId"
  Ingredient ||--o{ RecipeIngredient : "ingredientId"
  Facility ||--o{ Menu : "organizationId, facilityId"
  Menu ||--o{ MenuItem : "menuId"
  Recipe ||--o{ MenuItem : "recipeId"
  Facility ||--o{ MealOrder : "organizationId, facilityId"
  Resident ||--o{ MealOrder : "residentId"
  Recipe ||--o{ MealOrder : "recipeId"
  Facility ||--o{ KitchenStock : "organizationId, facilityId"
  Ingredient ||--o{ KitchenStock : "ingredientId"
  KitchenStock ||--o{ KitchenMovement : "stockId"
  Facility ||--o{ FoodWaste : "organizationId, facilityId"
  Facility ||--o{ KitchenCheckSchedule : "organizationId, facilityId"
  Facility ||--o{ SafetyCheck : "organizationId, facilityId"
  KitchenCheckSchedule |o--o{ SafetyCheck : "scheduleId"
  Facility ||--o{ Activity : "organizationId, facilityId"
  Activity ||--o{ ActivityParticipant : "activityId"
  Resident ||--o{ ActivityParticipant : "residentId"
  Resident ||--o{ ActivityProfile : "residentId"
  Resident ||--o{ ActivityRestriction : "residentId"
  Organization ||--o{ Visitor : "organizationId"
  Visitor ||--o{ VisitorRestriction : "visitorId"
  Resident |o--o{ VisitorRestriction : "residentId"
  Facility ||--o{ Visit : "organizationId, facilityId"
  Resident ||--o{ Visit : "residentId"
  Visitor ||--o{ Visit : "visitorId"
  Facility ||--o{ CallLog : "organizationId, facilityId"
  Facility ||--o{ Delivery : "organizationId, facilityId"
  Resident |o--o{ Delivery : "residentId"
  Facility ||--o{ Vehicle : "organizationId, facilityId"
  Vehicle ||--o{ VehicleLog : "vehicleId"
  Trip |o--o{ VehicleLog : "tripId"
  Facility ||--o{ Driver : "organizationId, facilityId"
  Facility ||--o{ Trip : "organizationId, facilityId"
  Resident |o--o{ Trip : "residentId"
  Appointment |o--o{ Trip : "appointmentId"
  Vehicle |o--o{ Trip : "vehicleId"
  Driver |o--o{ Trip : "driverId"
  Trip ||--o{ TripEvent : "tripId"
```

## Inventory procurement maintenance

```mermaid
erDiagram
  Organization ||--o{ InventoryItem : "organizationId"
  Facility ||--o{ StockLocation : "organizationId, facilityId"
  InventoryItem ||--o{ ReorderLevel : "itemId"
  Facility ||--o{ ReorderLevel : "facilityId"
  InventoryItem ||--o{ StockLot : "itemId"
  StockLocation ||--o{ StockLot : "locationId"
  StockLot ||--o{ InventoryMovement : "lotId"
  GoodsReceipt |o--o{ InventoryMovement : "goodsReceiptId"
  StockLocation ||--o{ StockCount : "locationId"
  StockCount ||--o{ StockCountLine : "countId"
  StockLot ||--o{ StockCountLine : "lotId"
  Organization ||--o{ Supplier : "organizationId"
  Facility ||--o{ PurchaseRequest : "organizationId, facilityId"
  PurchaseRequest ||--o{ PurchaseRequestLine : "requestId"
  Facility ||--o{ PurchaseOrder : "organizationId, facilityId"
  Supplier ||--o{ PurchaseOrder : "supplierId"
  PurchaseRequest |o--o{ PurchaseOrder : "requestId"
  PurchaseOrder ||--o{ PurchaseOrderLine : "orderId"
  PurchaseOrder ||--o{ GoodsReceipt : "orderId"
  GoodsReceipt ||--o{ GoodsReceiptLine : "receiptId"
  PurchaseOrderLine ||--o{ GoodsReceiptLine : "orderLineId"
  Facility ||--o{ Asset : "organizationId, facilityId"
  Room |o--o{ Asset : "roomId"
  Supplier |o--o{ Asset : "supplierId"
  Asset ||--o{ AssetEvent : "assetId"
  Vehicle |o--o{ MaintenanceRequest : "vehicleId"
  Facility ||--o{ MaintenanceRequest : "organizationId, facilityId"
  Room |o--o{ MaintenanceRequest : "roomId"
  Asset |o--o{ MaintenanceRequest : "assetId"
  Bed |o--o{ MaintenanceRequest : "bedId"
  Organization ||--o{ Contractor : "organizationId"
  Facility ||--o{ MaintenanceSchedule : "organizationId, facilityId"
  Room |o--o{ MaintenanceSchedule : "roomId"
  Asset |o--o{ MaintenanceSchedule : "assetId"
  Facility ||--o{ WorkOrder : "organizationId, facilityId"
  MaintenanceRequest |o--o{ WorkOrder : "requestId"
  MaintenanceSchedule |o--o{ WorkOrder : "scheduleId"
  Room |o--o{ WorkOrder : "roomId"
  Asset |o--o{ WorkOrder : "assetId"
  Contractor |o--o{ WorkOrder : "contractorId"
  Bed |o--o{ WorkOrder : "bedId"
  Vehicle |o--o{ WorkOrder : "vehicleId"
  WorkOrder ||--o{ WorkOrderCheck : "orderId"
  WorkOrder ||--o{ WorkOrderCost : "orderId"
  WorkOrder ||--o{ WorkOrderEvent : "orderId"
```

## Finance billing payments

```mermaid
erDiagram
  Organization ||--o{ ServiceCharge : "organizationId"
  TaxRate |o--o{ ServiceCharge : "taxRateId"
  Organization ||--o{ BillingPlan : "organizationId"
  BillingPlan ||--o{ BillingPlanLine : "planId"
  ServiceCharge ||--o{ BillingPlanLine : "chargeId"
  Resident ||--o{ BillingProfile : "residentId"
  BillingPlan |o--o{ BillingProfile : "planId"
  Facility ||--o{ Invoice : "organizationId, facilityId"
  Resident ||--o{ Invoice : "residentId"
  Invoice ||--o{ InvoiceLine : "invoiceId"
  Invoice ||--o{ FinancialAdjustment : "invoiceId"
  Facility ||--o{ Payment : "organizationId, facilityId"
  Resident ||--o{ Payment : "residentId"
  Payment ||--o{ PaymentAllocation : "paymentId"
  Invoice ||--o{ PaymentAllocation : "invoiceId"
  Payment ||--o{ Refund : "paymentId"
  Facility ||--o{ SupplierInvoice : "organizationId, facilityId"
  Supplier ||--o{ SupplierInvoice : "supplierId"
  PurchaseOrder |o--o{ SupplierInvoice : "orderId"
  SupplierInvoice ||--o{ SupplierPayment : "invoiceId"
  Facility ||--o{ Expense : "organizationId, facilityId"
  Organization ||--o{ Journal : "organizationId"
  Journal ||--o{ JournalLine : "journalId"
  Organization ||--o{ Reconciliation : "organizationId"
  Journal ||--o{ ReconciliationItem : "journalId"
  Reconciliation ||--o{ ReconciliationItem : "reconciliationId"
  Invoice ||--o{ PaymentTransaction : "invoiceId"
  Payment |o--o{ PaymentTransaction : "paymentId"
  WebhookEvent
```

## Family and communication

```mermaid
erDiagram
  Resident ||--o{ FamilyLink : "residentId"
  User ||--o{ FamilyLink : "userId"
  Resident ||--o{ FamilyUpdate : "residentId"
  ResidentDocument |o--o{ FamilyUpdate : "documentId"
  ResidentDocument ||--o{ DocumentShare : "documentId"
  Resident ||--o{ FamilyRequest : "residentId"
  FamilyRequest ||--o{ FamilyRequestReply : "requestId"
  Resident |o--o{ Conversation : "residentId"
  Conversation ||--o{ ConversationMember : "conversationId"
  Conversation ||--o{ Message : "conversationId"
  Announcement
  Announcement ||--o{ AnnouncementReceipt : "announcementId"
  Notification
  NotificationPreference
  Notification ||--o{ NotificationDelivery : "notificationId"
```

## Reporting and security

```mermaid
erDiagram
  SavedReport
  SavedReport ||--o{ ReportRun : "savedReportId"
  AccessReview
  AccessReview ||--o{ AccessReviewItem : "reviewId"
  AuditLog ||--o{ SecurityAcknowledgement : "auditId"
  BackupJob
```

## Push ai telemedicine devices

```mermaid
erDiagram
  PushSubscription
  AiDraft
  Resident ||--o{ Consultation : "residentId"
  Resident |o--o{ HealthDevice : "residentId"
  HealthDevice ||--o{ DeviceReading : "deviceId"
  HealthDevice ||--o{ DeviceEvent : "deviceId"
```

## Daily resident reports

```mermaid
erDiagram
  Resident ||--o{ DailyResidentReport : "residentId"
  DailyResidentReport ||--o{ DailyReportEntry : "reportId"
  DailyReportEntry |o--o{ DailyReportEntry : "correctsId"
  DailyResidentReport ||--o{ DailyCheckMark : "reportId"
  Resident ||--o{ DailyReportSchedule : "residentId"
  DailyResidentReport ||--o{ DailyReportRevision : "reportId"
  DailyResidentReport ||--o{ DailyReportAmendment : "reportId"
  DailyResidentReport ||--o{ DailyCorrectionRequest : "reportId"
  Resident ||--o{ ResidentAccessGrant : "residentId"
```

## Daily entry drafts

```mermaid
erDiagram
  DailyResidentReport ||--o{ DailyEntryDraft : "reportId"
```

## Daily assessment schedules

```mermaid
erDiagram
  DailyAssessmentSchedule
```

## Interim support plans

```mermaid
erDiagram
  Resident ||--o{ SupportPlan : "residentId"
```

## Care rounds

```mermaid
erDiagram
  Resident ||--o{ CareRoundRecord : "residentId"
```

## Access overrides

```mermaid
erDiagram
  Organization ||--o{ AccessOverride : "organizationId"
  Role |o--o{ AccessOverride : "roleKey"
  User |o--o{ AccessOverride : "userId"
  Permission ||--o{ AccessOverride : "permissionKey"
```

## Role approvals

```mermaid
erDiagram
  RoleApproval
```

## Staff records

```mermaid
erDiagram
  Employee ||--o{ EmploymentEvent : "employeeId"
  Organization ||--o{ TrainingRequirement : "organizationId"
```

## Tasks scheduling

```mermaid
erDiagram
  CareTask ||--o{ TaskDependency : "taskId"
  CareTask ||--o{ TaskDependency : "dependsOnId"
```

## Support centre

```mermaid
erDiagram
  Organization |o--o{ SupportTicket : "organizationId"
  SupportTicket ||--o{ SupportTicketEntry : "ticketId"
```

## Quotations returns

```mermaid
erDiagram
  PurchaseRequest ||--o{ PurchaseQuotation : "requestId"
  Supplier ||--o{ PurchaseQuotation : "supplierId"
  PurchaseOrder ||--o{ SupplierReturn : "orderId"
  SupplierReturn ||--o{ SupplierReturnLine : "returnId"
  InventoryMovement ||--o{ SupplierReturnLine : "movementId"
```

## Workforce completion

```mermaid
erDiagram
  LeaveTypeSetting
```

## Nutrition completion

```mermaid
erDiagram
  Resident ||--o{ NutritionEntry : "residentId"
  Organization ||--o{ DietPlanTemplate : "organizationId"
  Facility ||--o{ MealTime : "facilityId"
```

## Supply completion

```mermaid
erDiagram
  Supplier ||--o{ SupplierProduct : "supplierId"
  InventoryItem |o--o{ SupplierProduct : "itemId"
  Supplier ||--o{ SupplierContract : "supplierId"
  Supplier |o--o{ RecordDocument : "supplierId"
  Asset |o--o{ RecordDocument : "assetId"
  Expense |o--o{ RecordDocument : "expenseId"
```

## Finance completion

```mermaid
erDiagram
  Organization ||--o{ TaxRate : "organizationId"
  TaxRate |o--o{ FinanceSettings : "roomTaxRateId"
  Organization ||--o{ FinanceSettings : "organizationId"
  Invoice ||--o{ InvoiceSource : "invoiceId"
  Invoice ||--o{ InvoiceReminder : "invoiceId"
  Resident ||--o{ BillingContact : "residentId"
  Resident ||--o{ BillingAgreement : "residentId"
  Organization ||--o{ PlatformInvoice : "organizationId"
  SubscriptionPlan ||--o{ PlatformInvoice : "planId"
  PlatformInvoice ||--o{ PlatformPayment : "invoiceId"
```

## Communication completion

```mermaid
erDiagram
  Organization ||--o{ AlertRule : "organizationId"
  Organization ||--o{ Alert : "organizationId"
```

## Platform configuration

```mermaid
erDiagram
  Organization ||--o{ OrganizationSettings : "organizationId"
```
