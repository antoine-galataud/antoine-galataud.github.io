---
layout: post
title:  "Securing Groovy: forbidding imports"
date:   2014-11-15 13:15:00
categories: groovy security
comments: true
---

## Context
Groovy is great, and it's the dynamic language used in several projects I'm working on. The idea is to allow users (not end-users, but administrators and consultants who install and maintain apps) to express specific functional requirements;
Groovy is an obvious choice: easy to learn and extend, very flexible, easy to integrate in a JVM-based application.

There are several entry points to change application behavior when and where needed, but with the same common principle: we expose some functions, in the shape of other groovy scripts and java interfaces.

We try to expose only necessary packages in script edition (java interfaces, bundled groovy scripts); this requires to carefully identify needs and translate them into function packages, or domain specific languages. 
This has limitations, which are inherent to solving problems with DSLs, like cost of design, learning cost for users...
A customer may still need something we have not thought of and implemented, but this would go through the regular bug/requirement request and patch process.

Problem is: what if he decides to go with his own database queries? How can we guarantee data integrity and security?

## Groovy Shell

Groovy scripts are executed with <code>GroovyShell</code>. It is responsible for compiling user scripts and managing imports for the script. Note that script compilation has a cost, and we may have to execute thousands of them per second under heavy load. If you need performance, forget about <code>GroovyShell.evaluate()</code>, and prefer <code>GroovyShell.parse()</code> and <code>Script.run()</code>.

**An important note about thread-safety**: 
you can't cache <code>Script</code> objects and reuse them without being careful of synchronization problems. In complex scenarii, there could be no other choice than falling back to <code>GroovyClassLoader</code> usage, which doesn't provide compiler configuration options.

To manage imports required at compilation and runtime, and also to allow/disallow imports or other groovy language features (method definition, closure usage, ...), there's a very powerful feature available: <code>CompilerConfiguration</code>.
It allows to define imports (regular, static, static star or star imports), define white and black lists of imports, and set features to enable/disable.
Here is an example:

```java
package com.mypackage.scripting;

@Component
public class ScriptManager {
    
  @Value("${scripting.security.allowClosures}")
  private boolean             allowClosures;
  @Value("${scripting.security.allowMethodDefinition}")
  private boolean             allowMethodDefinition;
  @Value("${scripting.security.importsBlackList}")
  private String[]            blackList;

  [...]

  public Script compileScript(String scriptName, String code) throws Exception {
    GroovyShell shell = new GroovyShell(getCompilerConfiguration());
    GroovyCodeSource source = new GroovyCodeSource(code, scriptName, "");
    return shell.parse(source);
  }

  private CompilerConfiguration getCompilerConfiguration() {
     CompilerConfiguration cc = new CompilerConfiguration();

     // Add imports
     ImportCustomizer ic = new ImportCustomizer();
     ic.addImports("com.mypackage.MyDomainGroovyScript");
     ic.addStarImports("com.mypackage.sub");
     ic.addStaticStars("com.mypackage.sub2");

     // Define security
     SecureASTCustomizer securityCust = new SecureASTCustomizer();
     if (blackList != null) {
        securityCust.setImportsBlacklist(Arrays.asList(blackList));
        securityCust.setStaticImportsBlacklist(Arrays.asList(blackList));
        securityCust.setStarImportsBlacklist(Arrays.asList(blackList));
        securityCust.setStaticStarImportsBlacklist(Arrays.asList(blackList));
        securityCust.setIndirectImportCheckEnabled(true);
     }
     securityCust.setClosuresAllowed(allowClosures);
     securityCust.setMethodDefinitionAllowed(allowMethodDefinition);
     cc.addCompilationCustomizers(securityCust);
        
     return cc;
  }
}
```

You have first noticed that I'm using Spring here to define a bean and to inject properties file values. Here is a sample:

```properties
scripting.security.importsBlackList=groovy.sql, java.sql
scripting.security.allowClosures=true
scripting.security.allowMethodDefinition=true
```

And a Spring configuration file (you can use java-based configuration)[^1]:
<pre class="xml">&lt;?xml version="1.0" encoding="UTF-8"?&gt;
&lt;beans xmlns="http://www.springframework.org/schema/beans"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:context="http://www.springframework.org/schema/context"
    xsi:schemaLocation="
        http://www.springframework.org/schema/context
        http://www.springframework.org/schema/context/spring-context-3.2.xsd
	"&gt;
    &lt;context:component-scan base-package="com.mypackage.scripting"/&gt;
    &lt;context:property-placeholder location="classpath:scripting.properties" /&gt;
&lt;/beans&gt;</pre>

With this sample, everything from <code>groovy.sql</code> and <code>java.sql</code> will be forbidden during compilation (throws <code>java.lang.SecurityException</code>)

## Conclusion

We now have a convenient way to secure usage of Groovy when it's open and scripts are exposed to users. I've let packages blacklist open for flexibility purposes, so users can allow or disallow more of them.

## References

Slides written and presented by Guillaume Laforge, head of Groovy development: http://fr.slideshare.net/glaforge/going-to-mars-with-groovy-domainspecific-languages<br/>
It covers DSLs writting but also a lot of Groovy features.
<br/><br/>
[^1]: requires Spring 3.1
