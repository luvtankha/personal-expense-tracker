package io.portfolio;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.bson.Document;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.index.Index;
import org.springframework.data.mongodb.core.query.*;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.*;
import org.springframework.web.bind.annotation.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.util.*;

import static org.springframework.data.mongodb.core.query.Criteria.where;

@Component
class MongoIdentity implements IdentityStore {
    final MongoTemplate db;
    MongoIdentity(MongoTemplate db) { this.db = db; }
    public Optional<Account> byEmail(String email) { return Optional.ofNullable(db.findOne(Query.query(where("email").is(email)), Account.class, "users")); }
    public Optional<Account> account(String id) { return Optional.ofNullable(db.findById(id, Account.class, "users")); }
    public void store(Account account) { db.insert(account, "users"); }
    public void start(LoginSession session) { db.insert(session, "sessions"); }
    public boolean active(String id,String user) {
        return db.exists(Query.query(where("_id").is(id).and("user").is(user).and("expires").gt(Instant.now())), "sessions");
    }
    public void revoke(String id) { db.remove(Query.query(where("_id").is(id)), "sessions"); }
}

@Configuration
class LedgerIndexes {
    @Bean ApplicationRunner indexes(MongoTemplate db) {
        return context -> {
            db.indexOps("users").ensureIndex(new Index().on("email", Sort.Direction.ASC).unique());
            db.indexOps("sessions").ensureIndex(new Index().on("expires", Sort.Direction.ASC).expire(Duration.ZERO));
            db.indexOps("transactions").ensureIndex(new Index().on("owner", Sort.Direction.ASC).on("date", Sort.Direction.DESC).on("_id", Sort.Direction.DESC));
            db.indexOps("transactions").ensureIndex(new Index().on("owner", Sort.Direction.ASC).on("category", Sort.Direction.ASC).on("date", Sort.Direction.DESC));
            db.indexOps("budgets").ensureIndex(new Index().on("owner", Sort.Direction.ASC).on("month", Sort.Direction.ASC).unique());
        };
    }
}

enum Flow { INCOME, EXPENSE }
record Entry(String id, String owner, Flow type, String category, long minor, String date, String note) {}
record Input(@NotNull Flow type, @NotBlank @Size(max=30) String category,
             @NotNull @DecimalMin("0.01") @DecimalMax("999999999.99") @Digits(integer=9,fraction=2) BigDecimal amount,
             @NotNull LocalDate date, @Size(max=240) String note) {}
record EntryDto(String id, Flow type, String category, long minor, String date, String note) {
    static EntryDto from(Entry item) { return new EntryDto(item.id(), item.type(), item.category(), item.minor(), item.date(), item.note()); }
}
record Budget(String id, String owner, String month, long minor) {}
record BudgetInput(@NotNull @DecimalMin("0.00") @DecimalMax("999999999.99") @Digits(integer=9,fraction=2) BigDecimal amount) {}
record BudgetDto(String month, long limitMinor, long usedMinor) {}
record ChartMonth(String month, long income, long expenses) {}
record ChartCategory(String category, long total) {}
record Summary(long income, long expenses, long balance, List<ChartMonth> months, List<ChartCategory> categories) {}
record EntryPage(List<EntryDto> items, long total, int page, boolean more) {}

@Service
class Ledger {
    static final int PAGE_SIZE = 24;
    static final String ENTRIES = "transactions";
    static final Set<String> INCOME = Set.of("Salary", "Freelance", "Interest", "Gifts", "Other income");
    static final Set<String> EXPENSE = Set.of("Housing", "Groceries", "Dining", "Transport", "Shopping", "Health", "Utilities", "Entertainment", "Travel", "Other expense");
    final MongoTemplate db;
    Ledger(MongoTemplate db) { this.db = db; }

    private static long minor(BigDecimal amount) { return amount.movePointRight(2).longValueExact(); }

    private static void validate(Input input) {
        if (!(input.type() == Flow.INCOME ? INCOME : EXPENSE).contains(input.category())) throw Problems.bad("Choose a category for this transaction type.");
        if (input.date().getYear() < 1900 || input.date().getYear() > 2199) throw Problems.bad("Choose a date between 1900 and 2199.");
    }

    private Query matches(String user, LocalDate from, LocalDate to, Flow type, String category) {
        if (from != null && to != null && from.isAfter(to)) throw Problems.bad("The end date must follow the start date.");
        Criteria filter = where("owner").is(user);
        if (from != null || to != null) {
            Criteria date = filter.and("date");
            if (from != null) date.gte(from.toString());
            if (to != null) date.lte(to.toString());
        }
        if (type != null) filter.and("type").is(type.name());
        if (category != null && !category.isBlank()) filter.and("category").is(category);
        return Query.query(filter);
    }

    EntryPage entries(String user, LocalDate from, LocalDate to, Flow type, String category, int page) {
        if (page < 0 || page > 50000) throw Problems.bad("Invalid page.");
        var query = matches(user,from,to,type,category);
        long count = db.count(query, ENTRIES);
        var rows = db.find(query.with(Sort.by(Sort.Direction.DESC, "date", "_id")).skip((long) page * PAGE_SIZE).limit(PAGE_SIZE), Entry.class, ENTRIES);
        return new EntryPage(rows.stream().map(EntryDto::from).toList(), count, page, (long)(page+1)*PAGE_SIZE<count);
    }

    Summary summary(String user, LocalDate from, LocalDate to, Flow type, String category) {
        var filter = matches(user,from,to,type,category).getQueryObject();
        var group = new Document("_id",new Document("type","$type").append("category","$category").append("month",new Document("$substrBytes",List.of("$date",0,7))))
                .append("total",new Document("$sum","$minor"));
        var byMonth = new TreeMap<String,long[]>();
        var byCategory = new TreeMap<String,Long>();
        long income=0, expenses=0;
        for (var row : db.getCollection(ENTRIES).aggregate(List.of(new Document("$match",filter),new Document("$group",group)))) {
            var key = row.get("_id",Document.class);
            long total = ((Number)row.get("total")).longValue();
            var month = byMonth.computeIfAbsent(key.getString("month"), ignored -> new long[2]);
            if (key.getString("type").equals("INCOME")) { month[0]+=total; income+=total; }
            else { month[1]+=total; expenses+=total; byCategory.merge(key.getString("category"),total,Long::sum); }
        }
        return new Summary(income,expenses,income-expenses,
            byMonth.entrySet().stream().map(e -> new ChartMonth(e.getKey(),e.getValue()[0],e.getValue()[1])).toList(),
            byCategory.entrySet().stream().sorted(Map.Entry.<String,Long>comparingByValue().reversed()).map(e->new ChartCategory(e.getKey(),e.getValue())).toList());
    }

    EntryDto create(String user,Input input) {
        validate(input);
        var row = new Entry(UUID.randomUUID().toString(),user,input.type(),input.category(),minor(input.amount()),input.date().toString(),Objects.toString(input.note(),"").strip());
        return EntryDto.from(db.insert(row,ENTRIES));
    }

    EntryDto edit(String user,String id,Input input) {
        validate(input);
        var query = Query.query(where("_id").is(id).and("owner").is(user));
        var update = new Update().set("type",input.type().name()).set("category",input.category()).set("minor",minor(input.amount()))
            .set("date",input.date().toString()).set("note",Objects.toString(input.note(),"").strip());
        var changed = db.findAndModify(query, update, FindAndModifyOptions.options().returnNew(true),Entry.class,ENTRIES);
        if (changed==null) throw Problems.missing();
        return EntryDto.from(changed);
    }

    void delete(String user,String id) {
        if (db.remove(Query.query(where("_id").is(id).and("owner").is(user)),ENTRIES).getDeletedCount()==0) throw Problems.missing();
    }

    private static YearMonth month(String value) {
        try {
            var result = YearMonth.parse(value);
            if (result.getYear() < 1900 || result.getYear() > 2199) throw Problems.bad("Invalid budget month.");
            return result;
        }
        catch (DateTimeParseException error) { throw Problems.bad("Use YYYY-MM for the budget month."); }
    }

    BudgetDto budget(String user,String value) {
        var period = month(value);
        var record = db.findOne(Query.query(where("owner").is(user).and("month").is(value)),Budget.class,"budgets");
        var used = summary(user,period.atDay(1),period.atEndOfMonth(),Flow.EXPENSE,null).expenses();
        return new BudgetDto(value,record == null ? 0 : record.minor(), used);
    }

    BudgetDto budget(String user,String value,BudgetInput input) {
        month(value);
        db.upsert(Query.query(where("owner").is(user).and("month").is(value)),
            new Update().setOnInsert("_id",user+":"+value).set("minor",minor(input.amount())), "budgets");
        return budget(user,value);
    }

    private static String csvCell(String value) {
        String safe = value.stripLeading();
        if (!safe.isEmpty() && "=+-@\t\r\n".indexOf(safe.charAt(0))>=0) value="'"+value;
        return "\"" + value.replace("\"","\"\"") + "\"";
    }

    byte[] csv(String user,LocalDate from,LocalDate to,Flow type,String category) {
        var query = matches(user,from,to,type,category);
        if (db.count(query,ENTRIES)>10000) throw Problems.bad("Choose a smaller date range to export up to 10,000 transactions.");
        var csv = new StringBuilder("Date,Type,Category,Amount (INR),Note\r\n");
        for(var row:db.find(query.with(Sort.by(Sort.Direction.DESC,"date","_id")).limit(10000),Entry.class,ENTRIES)) {
            csv.append(row.date()).append(',').append(row.type()).append(',').append(csvCell(row.category())).append(',')
               .append(BigDecimal.valueOf(row.minor(),2).toPlainString()).append(',').append(csvCell(row.note())).append("\r\n");
        }
        return csv.toString().getBytes(StandardCharsets.UTF_8);
    }
}

@RestController @RequestMapping("/api")
class LedgerController {
    final Ledger ledger;
    LedgerController(Ledger ledger) { this.ledger=ledger; }

    @GetMapping("/transactions")
    EntryPage entries(@AuthenticationPrincipal Jwt jwt, @RequestParam(required=false) LocalDate from, @RequestParam(required=false) LocalDate to,
            @RequestParam(required=false) Flow type, @RequestParam(required=false) String category, @RequestParam(defaultValue="0") int page) {
        return ledger.entries(Auth.id(jwt),from,to,type,category,page);
    }

    @GetMapping("/summary")
    Summary summary(@AuthenticationPrincipal Jwt jwt, @RequestParam(required=false) LocalDate from, @RequestParam(required=false) LocalDate to,
            @RequestParam(required=false) Flow type, @RequestParam(required=false) String category) {
        return ledger.summary(Auth.id(jwt),from,to,type,category);
    }

    @PostMapping("/transactions") @ResponseStatus(HttpStatus.CREATED)
    EntryDto create(@AuthenticationPrincipal Jwt jwt,@Valid @RequestBody Input input) { return ledger.create(Auth.id(jwt),input); }

    @PutMapping("/transactions/{id}")
    EntryDto edit(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@Valid @RequestBody Input input) { return ledger.edit(Auth.id(jwt),id,input); }

    @DeleteMapping("/transactions/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@AuthenticationPrincipal Jwt jwt,@PathVariable String id) { ledger.delete(Auth.id(jwt),id); }

    @GetMapping("/budgets/{month}")
    BudgetDto budget(@AuthenticationPrincipal Jwt jwt,@PathVariable String month) { return ledger.budget(Auth.id(jwt),month); }

    @PutMapping("/budgets/{month}")
    BudgetDto budget(@AuthenticationPrincipal Jwt jwt,@PathVariable String month,@Valid @RequestBody BudgetInput input) { return ledger.budget(Auth.id(jwt),month,input); }

    @GetMapping("/transactions/export")
    ResponseEntity<byte[]> csv(@AuthenticationPrincipal Jwt jwt,@RequestParam(required=false) LocalDate from,@RequestParam(required=false) LocalDate to,
            @RequestParam(required=false) Flow type,@RequestParam(required=false) String category) {
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=ledger-transactions.csv")
                .contentType(MediaType.parseMediaType("text/csv;charset=UTF-8")).body(ledger.csv(Auth.id(jwt),from,to,type,category));
    }
}
