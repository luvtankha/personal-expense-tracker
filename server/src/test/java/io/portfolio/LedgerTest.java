package io.portfolio;

import com.fasterxml.jackson.databind.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.*;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.test.context.*;
import java.util.*;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT)
@EnabledIfEnvironmentVariable(named="TEST_MONGO_URI",matches=".+")
class LedgerTest {
    @DynamicPropertySource static void config(DynamicPropertyRegistry props) {
        props.add("spring.data.mongodb.uri",()->System.getenv("TEST_MONGO_URI"));
    }

    @Autowired TestRestTemplate http;
    @Autowired ObjectMapper mapper;
    @BeforeEach void client() { http.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory()); }
    record Result(int status, String body, ObjectMapper mapper) {
        JsonNode json() throws Exception { return mapper.readTree(body); }
    }
    Result call(HttpMethod method,String path,String bearer,Object body) {
        return call(method,path,bearer,body,Map.of());
    }
    Result call(HttpMethod method,String path,String bearer,Object body,Map<String,String> extra) {
        var headers=new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if(bearer!=null) headers.setBearerAuth(bearer);
        extra.forEach(headers::set);
        var response=http.exchange(path,method,new HttpEntity<>(body,headers),String.class);
        return new Result(response.getStatusCode().value(),response.getBody(),mapper);
    }
    String account(String role) throws Exception {
        var result=call(HttpMethod.POST,"/api/auth/signup",null,Map.of("name","Test "+role,"email",UUID.randomUUID()+"@example.com",
               "password","isolated-suite-password","role",role));
        assertThat(result.status()).isEqualTo(201);
        return result.json().path("token").asText();
    }

    @Test void exactMoneyIsolationRollupsBudgetsAndSafeExport() throws Exception {
        var owner=account("USER");
        var stranger=account("USER");
        assertThat(call(HttpMethod.GET,"/api/transactions",null,null).status()).isEqualTo(401);
        assertThat(call(HttpMethod.POST,"/api/transactions",owner,Map.of("type","EXPENSE","category","Salary","amount","1.00","date","2026-07-10")).status()).isEqualTo(400);
        assertThat(call(HttpMethod.POST,"/api/transactions",owner,Map.of("type","EXPENSE","category","Housing","amount","1.019","date","2026-07-10")).status()).isEqualTo(400);
        call(HttpMethod.POST,"/api/transactions",owner,Map.of("type","INCOME","category","Salary","amount","250.35","date","2026-07-01"));
        var expense=call(HttpMethod.POST,"/api/transactions",owner,Map.of("type","EXPENSE","category","Dining","amount","9.15","date","2026-07-10","note","=test"));
        assertThat(expense.status()).isEqualTo(201);
        String id=expense.json().path("id").asText();
        assertThat(call(HttpMethod.DELETE,"/api/transactions/"+id,stranger,null).status()).isEqualTo(404);
        var stats=call(HttpMethod.GET,"/api/summary",owner,null).json();
        assertThat(stats.path("balance").asLong()).isEqualTo(24120);
        assertThat(stats.path("months").path(0).path("expenses").asLong()).isEqualTo(915);
        assertThat(call(HttpMethod.GET,"/api/summary",stranger,null).json().path("balance").asLong()).isZero();
        var budget=call(HttpMethod.PUT,"/api/budgets/2026-07",owner,Map.of("amount","80.10")).json();
        assertThat(budget.path("limitMinor").asLong()).isEqualTo(8010);
        assertThat(budget.path("usedMinor").asLong()).isEqualTo(915);
        var csv=call(HttpMethod.GET,"/api/transactions/export?type=EXPENSE&category=Dining",owner,null);
        assertThat(csv.body()).contains("9.15","'=test").doesNotContain("Salary");
        assertThat(call(HttpMethod.GET,"/api/transactions?from=2026-08-01&to=2026-08-31",owner,null).json().path("total").asLong()).isZero();
        assertThat(call(HttpMethod.DELETE,"/api/transactions/"+id,owner,null).status()).isEqualTo(204);
        assertThat(call(HttpMethod.POST,"/api/auth/logout",owner,null).status()).isEqualTo(204);
        assertThat(call(HttpMethod.GET,"/api/summary",owner,null).status()).isEqualTo(401);
    }
}
