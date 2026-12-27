import CallQueueCore
import Contacts

/// Adds prospects to a group in the iPhone's contacts, so a call back shows who it is.
enum ContactGroup {
    static let name = "AI Product BD"

    /// Returns the contact identifier for each prospect that is now in Contacts.
    static func add(_ prospects: [Prospect]) async throws -> [UUID: String] {
        let store = CNContactStore()
        guard try await store.requestAccess(for: .contacts) else {
            throw CNError(.authorizationDenied)
        }
        let container = store.defaultContainerIdentifier()
        let group = try findOrCreateGroup(in: store, container: container)
        var identifiers: [UUID: String] = [:]
        let request = CNSaveRequest()
        var created: [(UUID, CNMutableContact)] = []

        for prospect in prospects where !prospect.isPractice && prospect.contactIdentifier == nil {
            let number = CNPhoneNumber(stringValue: prospect.phone.e164)
            let existing = try store.unifiedContacts(
                matching: CNContact.predicateForContacts(matching: number),
                keysToFetch: [CNContactIdentifierKey as CNKeyDescriptor]
            ).first
            // Someone already in Contacts is left as they are, not duplicated.
            if let existing {
                identifiers[prospect.id] = existing.identifier
                continue
            }
            let contact = contact(for: prospect, number: number)
            request.add(contact, toContainerWithIdentifier: container)
            request.addMember(contact, to: group)
            created.append((prospect.id, contact))
        }
        if !created.isEmpty { try store.execute(request) }
        for (id, contact) in created { identifiers[id] = contact.identifier }
        return identifiers
    }

    private static func findOrCreateGroup(
        in store: CNContactStore, container: String
    ) throws -> CNGroup {
        let groups = try store.groups(
            matching: CNGroup.predicateForGroupsInContainer(withIdentifier: container))
        if let group = groups.first(where: { $0.name == name }) { return group }
        let group = CNMutableGroup()
        group.name = name
        let request = CNSaveRequest()
        request.add(group, toContainerWithIdentifier: container)
        try store.execute(request)
        return group
    }

    private static func contact(
        for prospect: Prospect, number: CNPhoneNumber
    ) -> CNMutableContact {
        let contact = CNMutableContact()
        if let name = prospect.contact {
            let parts = PersonNameComponentsFormatter().personNameComponents(from: name)
            contact.givenName = parts?.givenName ?? name
            contact.middleName = parts?.middleName ?? ""
            contact.familyName = parts?.familyName ?? ""
        } else {
            contact.contactType = .organization
        }
        contact.organizationName = prospect.company
        contact.jobTitle = prospect.title ?? ""
        contact.phoneNumbers = [CNLabeledValue(label: CNLabelWork, value: number)]
        if let email = prospect.email {
            contact.emailAddresses = [CNLabeledValue(label: CNLabelWork, value: email as NSString)]
        }
        return contact
    }
}
