---
layout: post
title:  "SmartGWT relogin with Spring Security"
date:   2015-01-15 14:00:00
categories: spring-security smartgwt relogin security
comments: true
published: false
---

## Context

Re-login is a the name of a common feature in web applications: a user is asked to re-login after a period of inactivity, but isn't forced to do it by going back to a login page, and his current work is saved. 
How often in the past, while typing a long text in a form, have you got the bad surprise to lose your entire work when submitting it, because your session had expired? This is particularly true with long text typing, because it doesn't trigger activity on server side, hence not extending session expiration, but it could simply happen when reading a long text, or by doing any action that doesn't require a server call.

Here we'll see how to implement that with SmartGWT and Spring Security.

## Spring Security configuration

```xml
<?xml version="1.0" encoding="UTF-8"?>
<beans xmlns="http://www.springframework.org/schema/beans"
	xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" 
	xmlns:sec="http://www.springframework.org/schema/security"
	xmlns:context="http://www.springframework.org/schema/context"
	xsi:schemaLocation="
		http://www.springframework.org/schema/beans
        http://www.springframework.org/schema/beans/spring-beans-3.2.xsd
        http://www.springframework.org/schema/context
        http://www.springframework.org/schema/context/spring-context-3.2.xsd
		http://www.springframework.org/schema/security 
		http://www.springframework.org/schema/security/spring-security-3.2.xsd
	">

	<sec:http auto-config="true" entry-point-ref="authenticationEntryPoint" use-expressions="true">

		<sec:intercept-url pattern="login.html" access="permitAll"/>
		<sec:intercept-url pattern="/**" access="hasRole('ROLE_USER')"/>
		
		<sec:form-login 
			login-page="login.html" 
			authentication-failure-handler-ref="authenticationFailureHandler"
			authentication-success-handler-ref="authenticationSuccessHandler"
			default-target-url="index.html"/>
	</sec:http>

	<bean id="authenticationEntryPoint" class="com.sample.authentication.AuthenticationEntryPoint">
		<constructor-arg index="0" value="login.html"/>
	</bean>

	<bean id="authenticationFailureHandler" class="com.sample.authentication.AuthenticationFailureHandler"/>
	
	<bean id="authenticationSuccessHandler" class="com.fircosoft.cdb.server.authentication.CDBAuthenticationSuccessHandler">
    		<property name="defaultTargetUrl" value="index.html" />
	</bean>

```
